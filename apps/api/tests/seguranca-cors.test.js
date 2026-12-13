// Cabeçalhos de segurança e CORS, em todas as respostas da API.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { criarApp } from "../src/app.js";
import { POLITICA_DE_CONTEUDO } from "../src/middlewares/seguranca.js";

const bancoQueResponde = { query: async () => [[{ 1: 1 }], []] };
const FRONTEND = "http://localhost:3001";

async function subir(opcoes = {}) {
  const servidor = criarApp({ db: bancoQueResponde, ...opcoes }).listen(0, "127.0.0.1");
  await new Promise((resolve) => servidor.once("listening", resolve));
  return { servidor, url: `http://127.0.0.1:${servidor.address().port}` };
}

describe("cabeçalhos de segurança", () => {
  let api;
  before(async () => {
    api = await subir();
  });
  after(() => api.servidor.close());

  it("vão nas respostas da API, inclusive nos erros", async () => {
    for (const caminho of ["/health", "/nao-existe"]) {
      const res = await fetch(`${api.url}${caminho}`);
      assert.equal(res.headers.get("content-security-policy"), POLITICA_DE_CONTEUDO, caminho);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff", caminho);
      assert.equal(res.headers.get("x-frame-options"), "DENY", caminho);
      assert.equal(res.headers.get("referrer-policy"), "no-referrer", caminho);
    }
  });

  it("a política não libera nada: a API só devolve JSON", () => {
    assert.match(POLITICA_DE_CONTEUDO, /default-src 'none'/);
    assert.match(POLITICA_DE_CONTEUDO, /frame-ancestors 'none'/);
  });

  it("a API não serve mais o site antigo", async () => {
    for (const caminho of ["/", "/css/styles.css", "/js/app.js"]) {
      const res = await fetch(`${api.url}${caminho}`);
      assert.equal(res.status, 404, caminho);
      assert.equal((await res.json()).error.code, "NOT_FOUND");
    }
  });
});

describe("CORS", () => {
  let api;
  before(async () => {
    api = await subir({ corsOrigins: [FRONTEND] });
  });
  after(() => api.servidor.close());

  it("libera a origem do frontend", async () => {
    const res = await fetch(`${api.url}/health`, { headers: { Origin: FRONTEND } });
    assert.equal(res.headers.get("access-control-allow-origin"), FRONTEND);
  });

  it("não libera outra origem (a API responde, mas o navegador bloqueia)", async () => {
    const res = await fetch(`${api.url}/health`, { headers: { Origin: "http://localhost:5500" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), null);
  });

  it("responde o preflight (OPTIONS) de um POST com JSON e Authorization", async () => {
    const res = await fetch(`${api.url}/loans`, {
      method: "OPTIONS",
      headers: {
        Origin: FRONTEND,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,authorization",
      },
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), FRONTEND);
    assert.match(res.headers.get("access-control-allow-headers"), /Authorization/);
    assert.match(res.headers.get("access-control-allow-methods"), /POST/);
  });

  it("o cabeçalho vai também nas respostas de erro", async () => {
    const res = await fetch(`${api.url}/users/me`, { headers: { Origin: FRONTEND } });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get("access-control-allow-origin"), FRONTEND);
  });
});
