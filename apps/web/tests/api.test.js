// Chamadas HTTP do site (js/api.js), com um fetch falso no lugar da rede.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { criarApi, consulta, ErroApi } from "../js/api.js";

// Guarda cada chamada e responde com o que a função "responder" devolver.
function fetchFalso(responder) {
  const chamadas = [];
  const fetch = async (caminho, opcoes) => {
    chamadas.push({ caminho, ...opcoes });
    const { status = 200, corpo = null } = responder(caminho, opcoes) || {};
    return {
      status,
      ok: status >= 200 && status < 300,
      json: async () => {
        if (corpo === null) {
          throw new SyntaxError("Unexpected end of JSON input");
        }
        return corpo;
      },
    };
  };
  return { fetch, chamadas };
}

describe("consulta", () => {
  it("monta a query string sem os filtros vazios", () => {
    assert.equal(consulta({ search: "hollow knight", genre_id: "", offer: null, page: 2 }), "?search=hollow+knight&page=2");
    assert.equal(consulta({}), "");
  });
});

describe("criarApi", () => {
  it("envia JSON com o cookie da mesma origem e devolve o corpo", async () => {
    const { fetch, chamadas } = fetchFalso(() => ({ status: 201, corpo: { id: 7 } }));
    const api = criarApi({ fetch });
    assert.deepEqual(await api.alugar(3), { id: 7 });
    assert.equal(chamadas[0].caminho, "/loans");
    assert.equal(chamadas[0].method, "POST");
    assert.equal(chamadas[0].credentials, "same-origin");
    assert.equal(chamadas[0].headers["Content-Type"], "application/json");
    assert.equal(chamadas[0].body, JSON.stringify({ game_id: 3 }));
  });

  it("rotas sem corpo (pagar, devolver, sair) não mandam body nem Content-Type", async () => {
    const { fetch, chamadas } = fetchFalso(() => ({ status: 201, corpo: {} }));
    const api = criarApi({ fetch });
    await api.pagar(5);
    assert.equal(chamadas[0].caminho, "/loans/5/payments");
    assert.equal(chamadas[0].body, undefined);
    assert.equal(chamadas[0].headers["Content-Type"], undefined);
  });

  it("204 devolve null", async () => {
    const { fetch } = fetchFalso(() => ({ status: 204 }));
    assert.equal(await criarApi({ fetch }).retirar(1), null);
  });

  it("erro da API vira ErroApi com status, code e details", async () => {
    const { fetch } = fetchFalso(() => ({
      status: 409,
      corpo: { error: { code: "GAME_ALREADY_OWNED", message: "Esse jogo já é seu: foi comprado." } },
    }));
    await assert.rejects(criarApi({ fetch }).comprar(1), (erro) => {
      assert.ok(erro instanceof ErroApi);
      assert.equal(erro.status, 409);
      assert.equal(erro.code, "GAME_ALREADY_OWNED");
      assert.equal(erro.message, "Esse jogo já é seu: foi comprado.");
      assert.deepEqual(erro.details, []);
      return true;
    });
  });

  it("resposta de erro sem JSON e falha de rede também viram ErroApi", async () => {
    const { fetch } = fetchFalso(() => ({ status: 502 }));
    await assert.rejects(criarApi({ fetch }).minhaConta(), (erro) => erro.status === 502 && erro.code === null);

    const semRede = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(criarApi({ fetch: semRede }).minhaConta(), (erro) => erro.code === "NETWORK_ERROR" && erro.status === 0);
  });

  it("todas: junta as páginas até chegar no total", async () => {
    const itens = Array.from({ length: 150 }, (_, i) => ({ id: i + 1 }));
    const { fetch, chamadas } = fetchFalso((caminho) => {
      const params = new URL(caminho, "http://x").searchParams;
      const page = Number(params.get("page"));
      return { corpo: { data: itens.slice((page - 1) * 100, page * 100), page, limit: 100, total: itens.length } };
    });
    const todas = await criarApi({ fetch }).todas("/loans", { user_id: 3, status: "active" });
    assert.equal(todas.length, 150);
    assert.deepEqual(
      chamadas.map((c) => c.caminho),
      ["/loans?user_id=3&status=active&limit=100&page=1", "/loans?user_id=3&status=active&limit=100&page=2"]
    );
  });
});
