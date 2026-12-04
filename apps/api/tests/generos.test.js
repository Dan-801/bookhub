// Testes de /genres (só consulta, públicas) com repositórios em memória.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

describe("GET /genres", () => {
  it("200: pública, em ordem alfabética, sem contar jogos", async () => {
    const res = await api.esperar(200, "GET", "/genres");
    assert.deepEqual(res.corpo.data.map((g) => g.name), ["Ação", "Indie", "Plataforma", "RPG", "Simulação"]);
    assert.deepEqual(Object.keys(res.corpo.data[0]).sort(), ["id", "name", "rawg_id"]);
  });

  it("um gênero novo que veio do RAWG ao anunciar aparece na lista", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    await api.anunciar(ana.cookie, 777, { sale_price: 10 });
    const res = await api.esperar(200, "GET", "/genres");
    assert.ok(res.corpo.data.some((g) => g.name === "Adventure" && g.rawg_id === 3));
  });
});

describe("GET /genres/:id", () => {
  it("200: o gênero", async () => {
    const res = await api.esperar(200, "GET", "/genres/1");
    assert.deepEqual(res.corpo, { id: 1, rawg_id: 4, name: "Ação" });
  });

  it("400: id inválido; 404: não existe", async () => {
    assert.equal((await api.chamar("GET", "/genres/abc")).status, 400);
    assert.equal((await api.chamar("GET", "/genres/999")).status, 404);
  });

  it("criar, renomear e excluir ainda não existem (esperam o admin da plataforma)", async () => {
    assert.equal((await api.chamar("POST", "/genres", { body: { rawg_id: 4 } })).status, 404);
    assert.equal((await api.chamar("PATCH", "/genres/1", { body: { name: "X" } })).status, 404);
    assert.equal((await api.chamar("DELETE", "/genres/1")).status, 404);
  });
});
