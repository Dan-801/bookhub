// Testes de /members (membros da empresa ativa) com repositórios em memória.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

describe("exigências comuns", () => {
  it("401 sem login, 403 NO_ACTIVE_COMPANY sem empresa ativa", async () => {
    assert.equal((await api.chamar("GET", "/members")).status, 401);
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    for (const [metodo, caminho] of [
      ["GET", "/members"],
      ["POST", "/members"],
      ["GET", "/members/1"],
      ["PATCH", "/members/1"],
      ["DELETE", "/members/1"],
    ]) {
      const res = await api.chamar(metodo, caminho, { cookie });
      assert.equal(res.status, 403, `${metodo} ${caminho}`);
      assert.equal(res.corpo.error.code, "NO_ACTIVE_COMPANY");
    }
  });
});

describe("GET /members", () => {
  it("200: admin lista os membros da empresa ativa, paginado, em ordem de nome", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    await api.cadastrar("Carla", "carla@email.com");
    await api.adicionar(ana.cookie, "carla@email.com");

    const res = await api.esperar(200, "GET", "/members?limit=2&page=1", { cookie: ana.cookie });
    assert.equal(res.corpo.total, 3);
    assert.equal(res.corpo.limit, 2);
    assert.deepEqual(res.corpo.data.map((m) => [m.name, m.role]), [
      ["Ana", "admin"],
      ["Bruno", "member"],
    ]);
    assert.deepEqual(Object.keys(res.corpo.data[0]).sort(), [
      "email",
      "is_suspended",
      "joined_at",
      "name",
      "role",
      "user_id",
    ]);
  });

  it("isolamento: só aparecem os membros da empresa ativa", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const carla = await api.pessoa("Carla", "carla@email.com");
    await api.criarEmpresa(carla.cookie, "Clube do Cartucho");
    await api.adicionar(carla.cookie, "bruno@email.com");

    const daPixel = await api.esperar(200, "GET", "/members", { cookie: ana.cookie });
    assert.deepEqual(daPixel.corpo.data.map((m) => m.name), ["Ana", "Bruno"]);
    const doClube = await api.esperar(200, "GET", "/members", { cookie: carla.cookie });
    assert.deepEqual(doClube.corpo.data.map((m) => m.name), ["Bruno", "Carla"]);
  });

  it("filtra por role e por search; is_suspended é desta empresa", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    api.controle.suspender(empresa.id, bruno.usuario.id);
    api.controle.suspender(999, ana.usuario.id); // suspensão em outra empresa não conta aqui

    const admins = await api.esperar(200, "GET", "/members?role=admin", { cookie: ana.cookie });
    assert.deepEqual(admins.corpo.data.map((m) => [m.name, m.is_suspended]), [["Ana", false]]);
    const busca = await api.esperar(200, "GET", "/members?search=BRU", { cookie: ana.cookie });
    assert.deepEqual(busca.corpo.data.map((m) => [m.name, m.is_suspended]), [["Bruno", true]]);
  });

  it("403: membro que não é admin", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    const res = await api.chamar("GET", "/members", { cookie: bruno.cookie });
    assert.equal(res.status, 403);
    assert.equal(res.corpo.error.code, "FORBIDDEN");
  });

  it("400: role inválido, limit acima de 100, page zero e filtro desconhecido", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("GET", "/members?role=dono&limit=101&page=0&cor=azul", { cookie: ana.cookie });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["cor", "limit", "page", "role"]);
  });
});

describe("POST /members", () => {
  it("201: admin adiciona uma conta existente pelo e-mail, como member por padrão", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const carla = await api.cadastrar("Carla", "carla@email.com");
    const res = await api.esperar(201, "POST", "/members", { cookie: ana.cookie, body: { email: " CARLA@email.com" } });
    assert.equal(res.corpo.user_id, carla.id);
    assert.equal(res.corpo.role, "member");
  });

  it("201: com role admin; e quem saiu antes volta com o papel novo", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    await api.esperar(204, "DELETE", `/members/${bruno.usuario.id}`, { cookie: bruno.cookie });
    const res = await api.esperar(201, "POST", "/members", {
      cookie: ana.cookie,
      body: { email: "bruno@email.com", role: "admin" },
    });
    assert.equal(res.corpo.role, "admin");
  });

  it("404: não existe conta ativa com o e-mail", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("POST", "/members", { cookie: ana.cookie, body: { email: "ninguem@email.com" } });
    assert.equal(res.status, 404);
  });

  it("409: a pessoa já participa da empresa", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("POST", "/members", { cookie: ana.cookie, body: { email: "bruno@email.com" } });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "ALREADY_MEMBER");
  });

  it("400: e-mail inválido, role inválido ou campo não aceito", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("POST", "/members", {
      cookie: ana.cookie,
      body: { email: "x@", role: "dono", company_id: 2 },
    });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["company_id", "email", "role"]);
  });

  it("403: membro que não é admin", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    await api.cadastrar("Carla", "carla@email.com");
    const res = await api.chamar("POST", "/members", { cookie: bruno.cookie, body: { email: "carla@email.com" } });
    assert.equal(res.status, 403);
  });
});

describe("GET /members/:user_id", () => {
  it("200: o próprio membro e o admin veem o vínculo", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    await api.esperar(200, "GET", `/members/${bruno.usuario.id}`, { cookie: bruno.cookie });
    const res = await api.esperar(200, "GET", `/members/${bruno.usuario.id}`, { cookie: ana.cookie });
    assert.equal(res.corpo.email, "bruno@email.com");
  });

  it("403: membro vendo outro membro", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    assert.equal((await api.chamar("GET", `/members/${ana.usuario.id}`, { cookie: bruno.cookie })).status, 403);
  });

  it("404: pessoa que não participa da empresa ativa, mesmo participando de outra", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const carla = await api.pessoa("Carla", "carla@email.com");
    await api.criarEmpresa(carla.cookie, "Clube do Cartucho");
    assert.equal((await api.chamar("GET", `/members/${carla.usuario.id}`, { cookie: ana.cookie })).status, 404);
    assert.equal((await api.chamar("GET", "/members/999", { cookie: ana.cookie })).status, 404);
  });

  it("400: user_id que não é inteiro positivo", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("GET", "/members/abc", { cookie: ana.cookie });
    assert.equal(res.status, 400);
    assert.equal(res.corpo.error.details[0].field, "user_id");
  });
});

describe("PATCH /members/:user_id", () => {
  it("200: admin promove um membro, e o papel novo vale na sessão dele na hora", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const res = await api.esperar(200, "PATCH", `/members/${bruno.usuario.id}`, {
      cookie: ana.cookie,
      body: { role: "admin" },
    });
    assert.equal(res.corpo.role, "admin");
    await api.esperar(200, "GET", "/members", { cookie: bruno.cookie });
  });

  it("o papel é por empresa: admin numa, member na outra", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    const clube = await api.criarEmpresa(bruno.cookie, "Clube do Cartucho");
    await api.adicionar(bruno.cookie, "ana@email.com"); // Ana entra como member no Clube
    await api.ativar(ana.cookie, clube.id);
    assert.equal((await api.chamar("GET", "/members", { cookie: ana.cookie })).status, 403);
    await api.ativar(ana.cookie, empresa.id);
    await api.esperar(200, "GET", "/members", { cookie: ana.cookie });
  });

  it("403: admin tirando o próprio papel de admin", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("PATCH", `/members/${ana.usuario.id}`, { cookie: ana.cookie, body: { role: "member" } });
    assert.equal(res.status, 403);
  });

  it("403: membro que não é admin", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    const res = await api.chamar("PATCH", `/members/${bruno.usuario.id}`, {
      cookie: bruno.cookie,
      body: { role: "admin" },
    });
    assert.equal(res.status, 403);
  });

  it("404: pessoa de fora da empresa", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const carla = await api.cadastrar("Carla", "carla@email.com");
    const res = await api.chamar("PATCH", `/members/${carla.id}`, { cookie: ana.cookie, body: { role: "admin" } });
    assert.equal(res.status, 404);
  });

  it("400: role faltando, inválido ou campo não aceito", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    for (const body of [{}, { role: "dono" }, { role: "admin", name: "X" }]) {
      const res = await api.chamar("PATCH", `/members/${bruno.usuario.id}`, { cookie: ana.cookie, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });
});

describe("DELETE /members/:user_id", () => {
  it("204: admin remove um membro: vínculo encerrado, anúncios retirados e a sessão dele fica sem empresa", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    await api.esperar(204, "DELETE", `/members/${bruno.usuario.id}`, { cookie: ana.cookie });

    assert.ok(api.controle.vinculos.get(api.controle.chave(empresa.id, bruno.usuario.id)).deleted_at);
    assert.deepEqual(api.controle.jogosRetirados, [{ company_id: empresa.id, owner_id: bruno.usuario.id }]);
    const me = await api.esperar(200, "GET", "/users/me", { cookie: bruno.cookie });
    assert.equal(me.corpo.active_company, null, "continua logado, sem empresa ativa");
    const voltar = await api.chamar("PUT", "/auth/company", { cookie: bruno.cookie, body: { company_id: empresa.id } });
    assert.equal(voltar.status, 403);
  });

  it("204: o próprio membro sai da empresa", async () => {
    const { bruno } = await api.empresaComAdminEMembro();
    const res = await api.chamar("DELETE", `/members/${bruno.usuario.id}`, { cookie: bruno.cookie });
    assert.equal(res.status, 204);
    assert.equal(res.setCookie, null, "sair da empresa não é sair da conta");
  });

  it("204: admin sai quando há outro admin", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    await api.esperar(200, "PATCH", `/members/${bruno.usuario.id}`, { cookie: ana.cookie, body: { role: "admin" } });
    await api.esperar(204, "DELETE", `/members/${ana.usuario.id}`, { cookie: ana.cookie });
  });

  it("409: o último admin não sai", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const res = await api.chamar("DELETE", `/members/${ana.usuario.id}`, { cookie: ana.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "LAST_ADMIN");
  });

  it("409: aluguel em aberto nesta empresa; em outra empresa não bloqueia", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    api.controle.abrirAluguel(empresa.id + 100, bruno.usuario.id);
    api.controle.abrirAluguel(empresa.id, bruno.usuario.id);
    const res = await api.chamar("DELETE", `/members/${bruno.usuario.id}`, { cookie: ana.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "HAS_OPEN_LOAN");
  });

  it("409: um jogo do membro nesta empresa está alugado agora", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    api.controle.alugarJogoDe(empresa.id, bruno.usuario.id);
    const res = await api.chamar("DELETE", `/members/${bruno.usuario.id}`, { cookie: ana.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "GAME_CURRENTLY_LOANED");
  });

  it("403: membro removendo outra pessoa", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    assert.equal((await api.chamar("DELETE", `/members/${ana.usuario.id}`, { cookie: bruno.cookie })).status, 403);
  });

  it("404: pessoa de fora da empresa", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    assert.equal((await api.chamar("DELETE", "/members/999", { cookie: ana.cookie })).status, 404);
  });
});
