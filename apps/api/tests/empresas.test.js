// Testes de /companies com repositórios em memória.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

describe("POST /companies", () => {
  it("201: cria a empresa e quem criou vira o primeiro admin", async () => {
    const { usuario, cookie } = await api.pessoa("Ana", "ana@email.com");
    const res = await api.chamar("POST", "/companies", { cookie, body: { name: "  Locadora Pixel " } });
    assert.equal(res.status, 201);
    assert.ok(Number.isInteger(res.corpo.id));
    assert.equal(res.corpo.name, "Locadora Pixel");
    assert.equal(res.corpo.role, "admin");
    assert.ok(res.corpo.created_at);
    assert.equal(api.controle.vinculos.get(api.controle.chave(res.corpo.id, usuario.id)).role, "admin");
  });

  it("não troca a empresa ativa da sessão sozinho", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    await api.esperar(201, "POST", "/companies", { cookie, body: { name: "Locadora Pixel" } });
    assert.equal((await api.esperar(200, "GET", "/users/me", { cookie })).corpo.active_company, null);
  });

  it("400: nome faltando, só espaços, acima de 100 caracteres ou campo não aceito", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    for (const body of [{}, { name: "   " }, { name: "a".repeat(101) }, { name: "Pixel", owner_id: 1 }]) {
      assert.equal((await api.chamar("POST", "/companies", { cookie, body })).status, 400, JSON.stringify(body));
    }
  });

  it("401: sem login", async () => {
    assert.equal((await api.chamar("POST", "/companies", { body: { name: "Pixel" } })).status, 401);
  });
});

describe("GET /companies", () => {
  it("200: só as empresas de quem está logado, com o papel em cada uma, em ordem de nome", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    await api.criarEmpresa(bruno.cookie, "Clube do Cartucho");
    const carla = await api.pessoa("Carla", "carla@email.com");
    await api.criarEmpresa(carla.cookie, "Empresa da Carla");

    const res = await api.esperar(200, "GET", "/companies", { cookie: bruno.cookie });
    assert.deepEqual(
      res.corpo.data.map((c) => [c.name, c.role]),
      [
        ["Clube do Cartucho", "admin"],
        ["Locadora Pixel", "member"],
      ]
    );
    assert.ok(res.corpo.data.some((c) => c.id === empresa.id));
  });

  it("200: lista vazia para quem ainda não participa de nenhuma", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    assert.deepEqual((await api.esperar(200, "GET", "/companies", { cookie })).corpo, { data: [] });
  });
});

describe("GET /companies/:id", () => {
  it("200: membro vê a empresa, com o próprio papel", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    const res = await api.esperar(200, "GET", `/companies/${empresa.id}`, { cookie: bruno.cookie });
    assert.equal(res.corpo.name, "Locadora Pixel");
    assert.equal(res.corpo.role, "member");
  });

  it("404: empresa de que não participa responde igual a empresa inexistente", async () => {
    const { empresa } = await api.empresaComAdminEMembro();
    const carla = await api.pessoa("Carla", "carla@email.com");
    const alheia = await api.chamar("GET", `/companies/${empresa.id}`, { cookie: carla.cookie });
    const inexistente = await api.chamar("GET", "/companies/999", { cookie: carla.cookie });
    assert.equal(alheia.status, 404);
    assert.deepEqual(alheia.corpo, inexistente.corpo);
  });

  it("400: id que não é inteiro positivo", async () => {
    const { cookie } = await api.pessoa("Ana", "ana@email.com");
    for (const id of ["abc", "0", "-1", "1.5", "012", "99999999999"]) {
      const res = await api.chamar("GET", `/companies/${id}`, { cookie });
      assert.equal(res.status, 400, id);
      assert.equal(res.corpo.error.details[0].field, "id");
    }
  });
});

describe("PATCH /companies/:id", () => {
  it("200: admin renomeia", async () => {
    const { empresa, ana } = await api.empresaComAdminEMembro();
    const res = await api.esperar(200, "PATCH", `/companies/${empresa.id}`, {
      cookie: ana.cookie,
      body: { name: "Pixel Games" },
    });
    assert.equal(res.corpo.name, "Pixel Games");
  });

  it("403: membro que não é admin", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    const res = await api.chamar("PATCH", `/companies/${empresa.id}`, { cookie: bruno.cookie, body: { name: "X" } });
    assert.equal(res.status, 403);
    assert.equal(res.corpo.error.code, "FORBIDDEN");
  });

  it("404: quem não participa (nem sendo admin de outra empresa)", async () => {
    const { empresa } = await api.empresaComAdminEMembro();
    const carla = await api.pessoa("Carla", "carla@email.com");
    await api.criarEmpresa(carla.cookie, "Empresa da Carla");
    const res = await api.chamar("PATCH", `/companies/${empresa.id}`, { cookie: carla.cookie, body: { name: "X" } });
    assert.equal(res.status, 404);
  });

  it("400: nome inválido", async () => {
    const { empresa, ana } = await api.empresaComAdminEMembro();
    assert.equal((await api.chamar("PATCH", `/companies/${empresa.id}`, { cookie: ana.cookie, body: {} })).status, 400);
  });
});

describe("DELETE /companies/:id", () => {
  it("204: desativa, retira os anúncios, e quem estava nela fica logado sem empresa ativa", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    await api.esperar(204, "DELETE", `/companies/${empresa.id}`, { cookie: ana.cookie });

    assert.ok(api.controle.empresas.get(empresa.id).deleted_at);
    assert.deepEqual(api.controle.jogosRetirados, [{ company_id: empresa.id, owner_id: null }]);
    const me = await api.esperar(200, "GET", "/users/me", { cookie: bruno.cookie });
    assert.equal(me.corpo.active_company, null);
    assert.equal((await api.chamar("GET", "/members", { cookie: ana.cookie })).corpo.error.code, "NO_ACTIVE_COMPANY");
    assert.deepEqual((await api.esperar(200, "GET", "/companies", { cookie: ana.cookie })).corpo.data, []);
    assert.equal((await api.chamar("GET", `/companies/${empresa.id}`, { cookie: ana.cookie })).status, 404);
  });

  it("403: membro que não é admin", async () => {
    const { empresa, bruno } = await api.empresaComAdminEMembro();
    assert.equal((await api.chamar("DELETE", `/companies/${empresa.id}`, { cookie: bruno.cookie })).status, 403);
  });

  it("409: empresa com aluguel em aberto", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    api.controle.abrirAluguel(empresa.id, bruno.usuario.id);
    const res = await api.chamar("DELETE", `/companies/${empresa.id}`, { cookie: ana.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "HAS_OPEN_LOAN");
    assert.equal(api.controle.empresas.get(empresa.id).deleted_at, null);
  });

  it("aluguel em aberto em OUTRA empresa não bloqueia", async () => {
    const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
    const clube = await api.criarEmpresa(bruno.cookie, "Clube do Cartucho");
    api.controle.abrirAluguel(clube.id, bruno.usuario.id);
    await api.esperar(204, "DELETE", `/companies/${empresa.id}`, { cookie: ana.cookie });
  });
});
