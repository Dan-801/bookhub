// O site (apps/web) servido pela API no mesmo endereço, e os cabeçalhos de segurança.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarApp } from "../src/app.js";
import { POLITICA_DE_CONTEUDO } from "../src/middlewares/seguranca.js";

const bancoQueResponde = { query: async () => [[{ 1: 1 }], []] };

async function subir(opcoes = {}) {
  const servidor = criarApp({ db: bancoQueResponde, ...opcoes }).listen(0, "127.0.0.1");
  await new Promise((resolve) => servidor.once("listening", resolve));
  return { servidor, url: `http://127.0.0.1:${servidor.address().port}` };
}

describe("site servido pela API (pasta apps/web de verdade)", () => {
  let api;
  before(async () => {
    api = await subir();
  });
  after(() => api.servidor.close());

  it("GET / devolve a página", async () => {
    const res = await fetch(`${api.url}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/html/);
    assert.match(await res.text(), /<title>STAYVILE/);
  });

  it("serve o CSS e os módulos JavaScript com o tipo certo", async () => {
    const css = await fetch(`${api.url}/css/styles.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get("content-type"), /text\/css/);

    for (const arquivo of ["app.js", "api.js", "regras.js"]) {
      const js = await fetch(`${api.url}/js/${arquivo}`);
      assert.equal(js.status, 200, arquivo);
      assert.match(js.headers.get("content-type"), /javascript/);
    }
  });

  it("README, testes e package.json do site não ficam públicos", async () => {
    for (const caminho of ["/README.md", "/package.json", "/tests/regras.test.js", "/index.html", "/js/../package.json"]) {
      const res = await fetch(`${api.url}${caminho}`);
      assert.equal(res.status, 404, caminho);
      assert.equal((await res.json()).error.code, "NOT_FOUND");
    }
  });

  it("as rotas da API continuam respondendo JSON", async () => {
    const res = await fetch(`${api.url}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: "ok", db: "ok" });
  });
});

describe("cabeçalhos de segurança", () => {
  let api;
  before(async () => {
    api = await subir();
  });
  after(() => api.servidor.close());

  it("vão na página, nos arquivos e nas respostas da API, inclusive nos erros", async () => {
    for (const caminho of ["/", "/js/app.js", "/health", "/nao-existe"]) {
      const res = await fetch(`${api.url}${caminho}`);
      assert.equal(res.headers.get("content-security-policy"), POLITICA_DE_CONTEUDO, caminho);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff", caminho);
      assert.equal(res.headers.get("x-frame-options"), "DENY", caminho);
      assert.equal(res.headers.get("referrer-policy"), "same-origin", caminho);
    }
  });

  it("a política só deixa rodar script do próprio endereço e só aceita capas do RAWG de fora", () => {
    assert.match(POLITICA_DE_CONTEUDO, /script-src 'self'(;|$)/);
    assert.match(POLITICA_DE_CONTEUDO, /img-src 'self' https:\/\/media\.rawg\.io(;|$)/);
    assert.match(POLITICA_DE_CONTEUDO, /frame-ancestors 'none'/);
  });
});

describe("sem a pasta do site (ex.: imagem só com a API)", () => {
  let api;
  let pasta;
  before(async () => {
    pasta = mkdtempSync(join(tmpdir(), "stayvile-web-"));
    api = await subir({ pastaWeb: join(pasta, "nao-existe") });
  });
  after(() => {
    api.servidor.close();
    rmSync(pasta, { recursive: true, force: true });
  });

  it("GET / e os arquivos caem no 404 da API, sem erro 500", async () => {
    for (const caminho of ["/", "/css/styles.css"]) {
      const res = await fetch(`${api.url}${caminho}`);
      assert.equal(res.status, 404, caminho);
      assert.equal((await res.json()).error.code, "NOT_FOUND");
    }
  });
});
