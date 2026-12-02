// Testes da aplicação com um banco de mentira: rodam sem MySQL ligado.
// Cada teste sobe a API numa porta livre, faz a requisição de verdade e confere a resposta.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { criarApp } from "../src/app.js";
import { tratarErros } from "../src/middlewares/tratar-erros.js";
import { AppError, erroDeValidacao } from "../src/errors/app-error.js";

function bancoQueResponde() {
  return { query: async () => [[{ 1: 1 }], []] };
}

function bancoForaDoAr() {
  return {
    query: async () => {
      throw Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:3306"), { code: "ECONNREFUSED" });
    },
  };
}

async function subir(db) {
  const servidor = criarApp({ db }).listen(0, "127.0.0.1");
  await new Promise((resolve) => servidor.once("listening", resolve));
  const { port } = servidor.address();
  return { servidor, url: `http://127.0.0.1:${port}` };
}

// Silencia o console.error esperado nos testes de erro.
function semLogDeErro() {
  const original = console.error;
  console.error = () => {};
  return () => {
    console.error = original;
  };
}

describe("API com o banco respondendo", () => {
  let api;
  before(async () => {
    api = await subir(bancoQueResponde());
  });
  after(() => api.servidor.close());

  it("GET /health responde 200 com status ok", async () => {
    const res = await fetch(`${api.url}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: "ok", db: "ok" });
  });

  it("não anuncia que é Express", async () => {
    const res = await fetch(`${api.url}/health`);
    assert.equal(res.headers.get("x-powered-by"), null);
  });

  it("rota inexistente responde 404 no formato de erro", async () => {
    const res = await fetch(`${api.url}/nao-existe`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), {
      error: { code: "NOT_FOUND", message: "Rota não encontrada." },
    });
  });

  it("JSON malformado responde 400 VALIDATION_ERROR", async () => {
    const res = await fetch(`${api.url}/qualquer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"nome": ',
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), {
      error: { code: "VALIDATION_ERROR", message: "O corpo da requisição não é um JSON válido." },
    });
  });

  it("corpo acima de 100 kB responde 400", async () => {
    const res = await fetch(`${api.url}/qualquer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto: "x".repeat(110 * 1024) }),
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.message, "O corpo da requisição é grande demais.");
  });
});

describe("API com o banco fora do ar", () => {
  let api;
  let restaurarLog;
  before(async () => {
    restaurarLog = semLogDeErro();
    api = await subir(bancoForaDoAr());
  });
  after(() => {
    api.servidor.close();
    restaurarLog();
  });

  it("GET /health responde 503 DB_UNAVAILABLE", async () => {
    const res = await fetch(`${api.url}/health`);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error.code, "DB_UNAVAILABLE");
  });
});

describe("middleware de erro", () => {
  function respostaFalsa() {
    return {
      statusCode: null,
      corpo: null,
      status(codigo) {
        this.statusCode = codigo;
        return this;
      },
      json(corpo) {
        this.corpo = corpo;
        return this;
      },
    };
  }

  it("AppError sai com o status, o código e a mensagem dele", () => {
    const res = respostaFalsa();
    tratarErros(new AppError(409, "CONFLICT", "E-mail já cadastrado."), {}, res, () => {});
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.corpo, { error: { code: "CONFLICT", message: "E-mail já cadastrado." } });
  });

  it("erro de validação leva os details", () => {
    const res = respostaFalsa();
    const details = [{ field: "email", message: "Formato de e-mail inválido." }];
    tratarErros(erroDeValidacao(details), {}, res, () => {});
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.corpo, { error: { code: "VALIDATION_ERROR", message: "Dados inválidos.", details } });
  });

  it("erro inesperado vira 500 sem mostrar o detalhe interno", () => {
    const restaurarLog = semLogDeErro();
    const res = respostaFalsa();
    tratarErros(new Error("senha do banco: 123"), {}, res, () => {});
    restaurarLog();
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.corpo, { error: { code: "INTERNAL_ERROR", message: "Erro inesperado no servidor." } });
  });
});
