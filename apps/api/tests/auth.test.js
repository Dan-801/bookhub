// Testes de /auth (login, empresa ativa e logout) com repositórios em memória.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi, SENHA } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

describe("POST /auth/login", () => {
  it("200: devolve a conta e o cookie HttpOnly, Secure, SameSite=Lax, de 3 horas", async () => {
    await api.cadastrar("Ana", "ana@email.com");
    const res = await api.chamar("POST", "/auth/login", { body: { email: " ANA@email.com", password: SENHA } });
    assert.equal(res.status, 200);
    assert.equal(res.corpo.email, "ana@email.com");
    assert.match(res.cookie, /^stayvile_sessao=[0-9a-f]{64}$/);
    assert.match(res.setCookie, /HttpOnly/);
    assert.match(res.setCookie, /Secure/);
    assert.match(res.setCookie, /SameSite=Lax/);
    assert.match(res.setCookie, /Max-Age=10800/);
  });

  it("200: devolve também o token no corpo, o mesmo do cookie (para o servidor do Next)", async () => {
    await api.cadastrar("Ana", "ana@email.com");
    const res = await api.esperar(200, "POST", "/auth/login", { body: { email: "ana@email.com", password: SENHA } });
    assert.match(res.corpo.token, /^[0-9a-f]{64}$/);
    assert.equal(res.cookie, `stayvile_sessao=${res.corpo.token}`);
  });

  it("guarda no banco só o hash do token, não o token", async () => {
    await api.cadastrar("Ana", "ana@email.com");
    const cookie = await api.entrar("ana@email.com");
    const token = cookie.split("=")[1];
    const [sessao] = api.controle.sessoes.values();
    assert.notEqual(sessao.token_hash, token);
    assert.match(sessao.token_hash, /^[0-9a-f]{64}$/);
  });

  it("sem empresa nenhuma: entra, com active_company null", async () => {
    await api.cadastrar("Ana", "ana@email.com");
    const res = await api.esperar(200, "POST", "/auth/login", { body: { email: "ana@email.com", password: SENHA } });
    assert.equal(res.corpo.active_company, null);
  });

  it("com uma empresa só: entra direto nela", async () => {
    const { empresa } = await api.empresaComAdminEMembro();
    const res = await api.esperar(200, "POST", "/auth/login", { body: { email: "bruno@email.com", password: SENHA } });
    assert.equal(res.corpo.active_company.id, empresa.id);
    assert.equal(res.corpo.active_company.role, "member");
  });

  it("com várias empresas e sem company_id: entra sem empresa, para escolher depois", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    await api.criarEmpresa(bruno.cookie, "Clube do Cartucho");
    const res = await api.esperar(200, "POST", "/auth/login", { body: { email: "bruno@email.com", password: SENHA } });
    assert.equal(res.corpo.active_company, null);
  });

  it("com company_id: entra naquela empresa, com o papel dela", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    const clube = await api.criarEmpresa(bruno.cookie, "Clube do Cartucho");
    const res = await api.esperar(200, "POST", "/auth/login", {
      body: { email: "bruno@email.com", password: SENHA, company_id: clube.id },
    });
    assert.deepEqual(res.corpo.active_company, {
      id: clube.id,
      name: "Clube do Cartucho",
      role: "admin",
      is_suspended: false,
    });
  });

  it("403: company_id de empresa da qual não participa (ou que não existe), com a mesma resposta", async () => {
    const { empresa } = await api.empresaComAdminEMembro();
    await api.cadastrar("Carla", "carla@email.com");
    const deOutro = await api.chamar("POST", "/auth/login", {
      body: { email: "carla@email.com", password: SENHA, company_id: empresa.id },
    });
    const inexistente = await api.chamar("POST", "/auth/login", {
      body: { email: "carla@email.com", password: SENHA, company_id: 999 },
    });
    assert.equal(deOutro.status, 403);
    assert.equal(deOutro.corpo.error.code, "NOT_A_MEMBER");
    assert.deepEqual(deOutro.corpo, inexistente.corpo);
    assert.equal(deOutro.setCookie, null, "não cria sessão");
  });

  it("401 antes de 403: senha errada com company_id alheio não revela nada da empresa", async () => {
    const { empresa } = await api.empresaComAdminEMembro();
    await api.cadastrar("Carla", "carla@email.com");
    const res = await api.chamar("POST", "/auth/login", {
      body: { email: "carla@email.com", password: "errada-123", company_id: empresa.id },
    });
    assert.equal(res.status, 401);
  });

  it("401: senha errada e e-mail inexistente dão a mesma resposta", async () => {
    await api.cadastrar("Ana", "ana@email.com");
    const senhaErrada = await api.chamar("POST", "/auth/login", {
      body: { email: "ana@email.com", password: "errada-123" },
    });
    const semConta = await api.chamar("POST", "/auth/login", { body: { email: "zzz@email.com", password: SENHA } });
    assert.equal(senhaErrada.status, 401);
    assert.deepEqual(senhaErrada.corpo, semConta.corpo);
    assert.equal(senhaErrada.corpo.error.code, "INVALID_CREDENTIALS");
    assert.equal(senhaErrada.setCookie, null);
  });

  it("400: e-mail ou senha faltando, e company_id que não é inteiro positivo", async () => {
    const semSenha = await api.chamar("POST", "/auth/login", { body: { email: "ana@email.com" } });
    assert.equal(semSenha.status, 400);
    assert.deepEqual(semSenha.corpo.error.details.map((d) => d.field), ["password"]);

    for (const company_id of ["1", 0, 1.5, -2, null]) {
      const res = await api.chamar("POST", "/auth/login", { body: { email: "a@b.com", password: SENHA, company_id } });
      assert.equal(res.status, 400, `company_id=${JSON.stringify(company_id)}`);
      assert.equal(res.corpo.error.details[0].field, "company_id");
    }
  });
});

describe("PUT /auth/company", () => {
  it("200: troca a empresa ativa sem sair da conta, e o papel acompanha a empresa", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    await api.criarEmpresa(bruno.cookie, "Clube do Cartucho"); // fica ativa, com Bruno admin
    assert.equal((await api.esperar(200, "GET", "/users/me", { cookie: bruno.cookie })).corpo.active_company.role, "admin");

    const res = await api.esperar(200, "PUT", "/auth/company", { cookie: bruno.cookie, body: { company_id: empresa.id } });
    assert.equal(res.corpo.active_company.id, empresa.id);
    assert.equal(res.corpo.active_company.role, "member");
    // Como membro da Pixel, o Bruno não lista os membros.
    assert.equal((await api.chamar("GET", "/members", { cookie: bruno.cookie })).status, 403);
  });

  it("a troca vale só para a sessão atual, não para os outros aparelhos", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    const clube = await api.criarEmpresa(bruno.cookie, "Clube do Cartucho");
    const outroAparelho = await api.entrar("bruno@email.com", { companyId: empresa.id });
    await api.ativar(bruno.cookie, clube.id);
    const noOutro = await api.esperar(200, "GET", "/users/me", { cookie: outroAparelho });
    assert.equal(noOutro.corpo.active_company.id, empresa.id);
  });

  it("403: empresa da qual não participa", async () => {
    const { empresa } = await api.empresaComAdminEMembro();
    const carla = await api.pessoa("Carla", "carla@email.com");
    const res = await api.chamar("PUT", "/auth/company", { cookie: carla.cookie, body: { company_id: empresa.id } });
    assert.equal(res.status, 403);
    assert.equal(res.corpo.error.code, "NOT_A_MEMBER");
  });

  it("400: company_id faltando, inválido ou campo não aceito", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    assert.equal((await api.chamar("PUT", "/auth/company", { cookie, body: {} })).status, 400);
    assert.equal((await api.chamar("PUT", "/auth/company", { cookie, body: { company_id: "abc" } })).status, 400);
    const extra = await api.chamar("PUT", "/auth/company", { cookie, body: { company_id: 1, role: "admin" } });
    assert.equal(extra.status, 400);
  });

  it("401: sem login", async () => {
    assert.equal((await api.chamar("PUT", "/auth/company", { body: { company_id: 1 } })).status, 401);
  });
});

describe("POST /auth/logout", () => {
  it("204: apaga a sessão, limpa o cookie, e o cookie antigo deixa de valer", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("POST", "/auth/logout", { cookie });
    assert.equal(res.status, 204);
    assert.match(res.setCookie, /stayvile_sessao=;/);
    assert.equal(api.controle.sessoes.size, 0);
    assert.equal((await api.chamar("GET", "/users/me", { cookie })).status, 401);
  });

  it("401: sem login", async () => {
    const res = await api.chamar("POST", "/auth/logout");
    assert.equal(res.status, 401);
    assert.equal(res.corpo.error.code, "UNAUTHORIZED");
  });
});

describe("token no cabeçalho Authorization: Bearer (ADR 0010)", () => {
  it("vale como o cookie: GET /users/me, troca de empresa e logout", async () => {
    await api.cadastrar("Ana", "ana@email.com");
    const { corpo } = await api.esperar(200, "POST", "/auth/login", { body: { email: "ana@email.com", password: SENHA } });
    const headers = { Authorization: `Bearer ${corpo.token}` };

    const eu = await api.esperar(200, "GET", "/users/me", { headers });
    assert.equal(eu.corpo.email, "ana@email.com");

    assert.equal((await api.chamar("POST", "/auth/logout", { headers })).status, 204);
    assert.equal((await api.chamar("GET", "/users/me", { headers })).status, 401);
  });

  it("401: token errado, outro tipo de Authorization ou cabeçalho vazio", async () => {
    const token = "a".repeat(64);
    for (const valor of [`Bearer ${token}`, `Basic ${token}`, "Bearer", "Bearer x y"]) {
      const res = await api.chamar("GET", "/users/me", { headers: { Authorization: valor } });
      assert.equal(res.status, 401, valor);
      assert.equal(res.corpo.error.code, "UNAUTHORIZED", valor);
    }
  });

  it("o Authorization tem a preferência: com ele inválido, o cookie válido não salva", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("GET", "/users/me", { cookie, headers: { Authorization: "Bearer invalido" } });
    assert.equal(res.status, 401);
  });
});
