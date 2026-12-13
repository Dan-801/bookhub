// Cliente do RAWG com um fetch falso: confere a URL montada, a conversão da
// resposta e que toda falha vira 502 RAWG_UNAVAILABLE, sem a chave no log.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { criarRawgClient, DESCRICAO_MAX } from "../src/clients/rawg.client.js";

const CHAVE = "chave-secreta-123";

// fetch falso: guarda as URLs pedidas e devolve a resposta programada.
function fetchFalso(responder) {
  const pedidos = [];
  const buscar = async (url, opcoes) => {
    pedidos.push({ url: new URL(url), opcoes });
    return responder(url);
  };
  return { buscar, pedidos };
}

const json = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

let logs;
let errorOriginal;
beforeEach(() => {
  logs = [];
  errorOriginal = console.error;
  console.error = (...partes) => logs.push(partes.join(" "));
});
afterEach(() => {
  console.error = errorOriginal;
});

async function esperar502(promessa) {
  await assert.rejects(promessa, (erro) => erro.status === 502 && erro.code === "RAWG_UNAVAILABLE");
  assert.ok(logs.length > 0, "o motivo vai para o log");
  assert.ok(logs.every((linha) => !linha.includes(CHAVE)), "a chave nunca aparece no log");
}

describe("cliente do RAWG", () => {
  it("buscarJogos: monta a URL com search, page, page_size e key, e converte os resultados", async () => {
    const { buscar, pedidos } = fetchFalso(() =>
      json(200, {
        count: 42,
        results: [{ id: 9767, name: "Hollow Knight", released: "2017-02-23", background_image: "https://x/h.jpg", rating: 4.4 }],
      })
    );
    const rawg = criarRawgClient({ apiKey: CHAVE, fetch: buscar });
    const r = await rawg.buscarJogos({ search: "hollow knight", page: 2 });

    assert.deepEqual(r, {
      total: 42,
      jogos: [{ rawg_id: 9767, name: "Hollow Knight", released_at: "2017-02-23", cover_url: "https://x/h.jpg" }],
    });
    const { url } = pedidos[0];
    assert.equal(url.origin + url.pathname, "https://api.rawg.io/api/games");
    assert.equal(url.searchParams.get("search"), "hollow knight");
    assert.equal(url.searchParams.get("page"), "2");
    assert.equal(url.searchParams.get("page_size"), "20");
    assert.equal(url.searchParams.get("key"), CHAVE);
  });

  it("buscarJogo: a descrição vem do description_raw (texto puro), sem espaços nas pontas e cortada no limite", async () => {
    const longa = "a".repeat(DESCRICAO_MAX + 50);
    const fichas = { 1: "  Uma aventura.\n\nCom dois parágrafos.  ", 2: longa };
    const { buscar } = fetchFalso((url) => {
      const id = Number(new URL(url).pathname.split("/").pop());
      return json(200, { id, name: "X", description: "<p>html</p>", description_raw: fichas[id], genres: [] });
    });
    const rawg = criarRawgClient({ apiKey: CHAVE, fetch: buscar });
    assert.equal((await rawg.buscarJogo(1)).description, "Uma aventura.\n\nCom dois parágrafos.");
    const cortada = (await rawg.buscarJogo(2)).description;
    assert.equal(cortada.length, DESCRICAO_MAX);
    assert.ok(cortada.endsWith("…"));
  });

  it("buscarJogos: página depois da última (404 do RAWG) vira lista vazia", async () => {
    const rawg = criarRawgClient({ apiKey: CHAVE, fetch: fetchFalso(() => json(404, { detail: "Invalid page." })).buscar });
    assert.deepEqual(await rawg.buscarJogos({ search: "x", page: 99 }), { total: 0, jogos: [] });
  });

  it("buscarJogo: ficha com gêneros; data, capa e descrição vazias viram null; 404 vira null", async () => {
    const { buscar, pedidos } = fetchFalso((url) =>
      String(url).includes("/games/1?")
        ? json(200, { id: 1, name: "Sem Data", released: null, background_image: "", genres: [{ id: 4, name: "Action", slug: "action" }] })
        : json(404, { detail: "Not found." })
    );
    const rawg = criarRawgClient({ apiKey: CHAVE, fetch: buscar });
    assert.deepEqual(await rawg.buscarJogo(1), {
      rawg_id: 1,
      name: "Sem Data",
      released_at: null,
      cover_url: null,
      description: null,
      genres: [{ rawg_id: 4, name: "Action" }],
    });
    assert.equal(pedidos[0].url.pathname, "/api/games/1");
    assert.equal(await rawg.buscarJogo(2), null);
  });

  it("502: sem chave configurada, sem nem tentar a rede", async () => {
    const { buscar, pedidos } = fetchFalso(() => json(200, {}));
    await esperar502(criarRawgClient({ apiKey: null, fetch: buscar }).buscarJogos({ search: "x", page: 1 }));
    assert.equal(pedidos.length, 0);
  });

  it("502: erro 5xx, chave recusada (401) ou resposta que não é JSON", async () => {
    for (const resposta of [json(500, {}), json(401, { error: "invalid key" }), new Response("<html>", { status: 200 })]) {
      const rawg = criarRawgClient({ apiKey: CHAVE, fetch: fetchFalso(() => resposta).buscar });
      await esperar502(rawg.buscarJogo(9767));
    }
  });

  it("502: sem resposta (rede caiu ou passou do tempo)", async () => {
    const rawg = criarRawgClient({
      apiKey: CHAVE,
      timeoutMs: 20,
      fetch: (url, { signal }) =>
        new Promise((_, rejeitar) => signal.addEventListener("abort", () => rejeitar(signal.reason))),
    });
    await esperar502(rawg.buscarJogos({ search: "x", page: 1 }));
    assert.match(logs[0], /TimeoutError/);
  });
});
