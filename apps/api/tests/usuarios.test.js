// Testes de /users (a conta da pessoa) com repositórios em memória: rodam sem MySQL.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi, SENHA } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

describe("POST /users", () => {
  it("201: cria a conta sem empresa, sem password_hash, e-mail em minúsculas e nome sem espaços nas pontas", async () => {
    const res = await api.chamar("POST", "/users", {
      body: { name: "  Ana Souza ", email: " Ana@Email.COM ", password: SENHA },
    });
    assert.equal(res.status, 201);
    assert.ok(Number.isInteger(res.corpo.id) && res.corpo.id > 0, "id inteiro gerado pelo banco (ADR 0008)");
    assert.deepEqual(Object.keys(res.corpo).sort(), ["created_at", "email", "id", "name"]);
    assert.equal(res.corpo.name, "Ana Souza");
    assert.equal(res.corpo.email, "ana@email.com");
  });

  it("guarda só o hash da senha, nunca a senha", async () => {
    const { id } = await api.cadastrar("Ana", "ana@email.com");
    const hash = api.controle.usuarios.get(id).password_hash;
    assert.notEqual(hash, SENHA);
    assert.match(hash, /^scrypt\$/);
  });

  it("400: lista todos os campos obrigatórios que faltam", async () => {
    const res = await api.chamar("POST", "/users", { body: {} });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.code, "VALIDATION_ERROR");
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["email", "name", "password"]);
  });

  it("400: nome só com espaços, e-mail inválido e senha curta", async () => {
    const res = await api.chamar("POST", "/users", { body: { name: "   ", email: "ana@", password: "1234567" } });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["email", "name", "password"]);
  });

  it("400: nome acima de 100 caracteres", async () => {
    const res = await api.chamar("POST", "/users", {
      body: { name: "a".repeat(101), email: "a@b.com", password: SENHA },
    });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.details[0].field, "name");
  });

  it("400: role não é aceito no cadastro", async () => {
    const res = await api.chamar("POST", "/users", {
      body: { name: "Ana", email: "ana@email.com", password: SENHA, role: "admin" },
    });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details, [
      { field: "role", message: "Ninguém escolhe o próprio papel no cadastro." },
    ]);
  });

  it("400: body que não é JSON", async () => {
    const res = await fetch(`${api.url}/users`, { method: "POST", body: "name=Ana" });
    assert.equal(res.status, 400);
  });

  it("409: e-mail já usado, sem diferença de maiúsculas", async () => {
    await api.cadastrar("Ana", "ana@email.com");
    const res = await api.chamar("POST", "/users", {
      body: { name: "Outra", email: "ANA@email.com", password: SENHA },
    });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "EMAIL_ALREADY_USED");
  });

  it("409: e-mail de conta desativada continua ocupado", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    await api.esperar(204, "DELETE", "/users/me", { cookie });
    const res = await api.chamar("POST", "/users", { body: { name: "Ana", email: "ana@email.com", password: SENHA } });
    assert.equal(res.status, 409);
  });
});

describe("GET /users/me", () => {
  it("200: sem empresa ativa, active_company vem null", async () => {
    const { usuario, cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("GET", "/users/me", { cookie });
    assert.equal(res.status, 200);
    assert.deepEqual(res.corpo, { ...usuario, active_company: null });
  });

  it("200: com empresa ativa, traz a empresa, o papel nela e is_suspended", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    const daAna = await api.esperar(200, "GET", "/users/me", { cookie: ana.cookie });
    assert.deepEqual(daAna.corpo.active_company, {
      id: empresa.id,
      name: "Locadora Pixel",
      role: "admin",
      is_suspended: false,
    });
    const doBruno = await api.esperar(200, "GET", "/users/me", { cookie: bruno.cookie });
    assert.equal(doBruno.corpo.active_company.role, "member");
  });

  it("is_suspended é da empresa ativa: suspenso numa empresa, livre na outra", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    const outra = await api.criarEmpresa(bruno.cookie, "Clube do Cartucho"); // já ativa para o Bruno
    api.controle.suspender(empresa.id, bruno.usuario.id);

    const noClube = await api.esperar(200, "GET", "/users/me", { cookie: bruno.cookie });
    assert.equal(noClube.corpo.active_company.id, outra.id);
    assert.equal(noClube.corpo.active_company.is_suspended, false);

    const naPixel = await api.ativar(bruno.cookie, empresa.id);
    assert.equal(naPixel.active_company.is_suspended, true);
    assert.equal((await api.esperar(200, "GET", "/users/me", { cookie: ana.cookie })).corpo.active_company.is_suspended, false);
  });

  it("401: sem cookie, com cookie inventado e com sessão vencida (3h)", async () => {
    const { usuario, cookie } = await api.pessoa("Ana", "ana@email.com");
    assert.equal((await api.chamar("GET", "/users/me")).status, 401);
    assert.equal((await api.chamar("GET", "/users/me", { cookie: `stayvile_sessao=${"a".repeat(64)}` })).status, 401);
    assert.equal((await api.chamar("GET", "/users/me", { cookie: "stayvile_sessao=x'; DROP TABLE users" })).status, 401);
    api.controle.vencerSessoesDe(usuario.id);
    assert.equal((await api.chamar("GET", "/users/me", { cookie })).status, 401);
  });

  it("acha o cookie da sessão no meio de outros cookies", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("GET", "/users/me", { cookie: `tema=escuro; ${cookie}; outro=1` });
    assert.equal(res.status, 200);
  });
});

describe("PATCH /users/me", () => {
  it("200: muda o nome e o e-mail, e devolve a conta com a empresa ativa", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("PATCH", "/users/me", {
      cookie: ana.cookie,
      body: { name: "Ana S.", email: "NOVA@email.com" },
    });
    assert.equal(res.status, 200);
    assert.equal(res.corpo.name, "Ana S.");
    assert.equal(res.corpo.email, "nova@email.com");
    assert.equal(res.corpo.active_company.role, "admin");
  });

  it("400: body vazio, campo não aceito e current_password sem password", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    assert.equal((await api.chamar("PATCH", "/users/me", { cookie, body: {} })).status, 400);
    const naoAceito = await api.chamar("PATCH", "/users/me", { cookie, body: { name: "A", id: 3 } });
    assert.deepEqual(naoAceito.corpo.error.details, [{ field: "id", message: "Campo não aceito." }]);
    const soAtual = await api.chamar("PATCH", "/users/me", { cookie, body: { current_password: SENHA } });
    assert.equal(soAtual.status, 400);
  });

  it("400: role não existe mais na conta (o papel é por empresa)", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("PATCH", "/users/me", { cookie, body: { role: "admin" } });
    assert.equal(res.status, 400);
    assert.match(res.corpo.error.details[0].message, /\/members/);
  });

  it("400: trocar a senha sem current_password", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("PATCH", "/users/me", { cookie, body: { password: "nova-senha-456" } });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.details[0].field, "current_password");
  });

  it("401: current_password errada", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("PATCH", "/users/me", {
      cookie,
      body: { password: "nova-senha-456", current_password: "errada-123" },
    });
    assert.equal(res.status, 401);
    assert.equal(res.corpo.error.code, "WRONG_CURRENT_PASSWORD");
  });

  it("troca de senha: encerra as outras sessões, mantém a atual, e a senha nova passa a valer", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    const outroAparelho = await api.entrar("ana@email.com");

    await api.esperar(200, "PATCH", "/users/me", {
      cookie,
      body: { password: "nova-senha-456", current_password: SENHA },
    });
    assert.equal((await api.chamar("GET", "/users/me", { cookie })).status, 200);
    assert.equal((await api.chamar("GET", "/users/me", { cookie: outroAparelho })).status, 401);

    const senhaAntiga = await api.chamar("POST", "/auth/login", { body: { email: "ana@email.com", password: SENHA } });
    assert.equal(senhaAntiga.status, 401);
    await api.entrar("ana@email.com", { password: "nova-senha-456" });
  });

  it("409: novo e-mail já é de outra conta", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    await api.cadastrar("Bruno", "bruno@email.com");
    const res = await api.chamar("PATCH", "/users/me", { cookie, body: { email: "bruno@email.com" } });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "EMAIL_ALREADY_USED");
  });

  it("401: sem login", async () => {
    assert.equal((await api.chamar("PATCH", "/users/me", { body: { name: "X" } })).status, 401);
  });
});

describe("DELETE /users/me", () => {
  it("204: desativa a conta, limpa o cookie, encerra as sessões e retira os anúncios", async () => {
    const { usuario, cookie } = await api.pessoa("Ana", "ana@email.com");
    const outroAparelho = await api.entrar("ana@email.com");

    const res = await api.chamar("DELETE", "/users/me", { cookie });
    assert.equal(res.status, 204);
    assert.match(res.setCookie, /stayvile_sessao=;/);
    assert.ok(api.controle.usuarios.get(usuario.id).deleted_at, "o registro continua, só desativado");
    assert.equal(api.controle.sessoes.size, 0);
    assert.equal((await api.chamar("GET", "/users/me", { cookie: outroAparelho })).status, 401);
    assert.deepEqual(api.controle.jogosRetirados, [{ company_id: null, owner_id: usuario.id }]);
  });

  it("401: conta desativada não entra mais", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    await api.esperar(204, "DELETE", "/users/me", { cookie });
    const res = await api.chamar("POST", "/auth/login", { body: { email: "ana@email.com", password: SENHA } });
    assert.equal(res.status, 401);
  });

  it("409: aluguel em aberto em qualquer empresa", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    api.controle.abrirAluguel(empresa.id, bruno.usuario.id);
    const res = await api.chamar("DELETE", "/users/me", { cookie: bruno.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "HAS_OPEN_LOAN");
  });

  it("409: um jogo da conta está alugado agora por outra pessoa", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    api.controle.alugarJogoDe(empresa.id, bruno.usuario.id);
    const res = await api.chamar("DELETE", "/users/me", { cookie: bruno.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "GAME_CURRENTLY_LOANED");
    assert.equal(api.controle.usuarios.get(bruno.usuario.id).deleted_at, null);
  });

  it("409: único admin de uma empresa não desativa a conta; com outro admin, desativa", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("DELETE", "/users/me", { cookie: ana.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "LAST_ADMIN");

    await api.cadastrar("Carla", "carla@email.com");
    await api.adicionar(ana.cookie, "carla@email.com", "admin");
    await api.esperar(204, "DELETE", "/users/me", { cookie: ana.cookie });
  });
});

describe("rotas antigas de /users", () => {
  it("404: GET /users e /users/:id saíram (os membros ficam em /members)", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    assert.equal((await api.chamar("GET", "/users", { cookie: ana.cookie })).status, 404);
    assert.equal((await api.chamar("GET", "/users/1", { cookie: ana.cookie })).status, 404);
  });
});
