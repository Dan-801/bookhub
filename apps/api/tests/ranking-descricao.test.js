// Top 10 da semana (GET /games/ranking) e a descrição do anúncio (POST e PATCH /games),
// com repositórios em memória e o RAWG falso.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

const DIA = 24 * 60 * 60 * 1000;

// Ana (admin) anuncia três jogos; Bruno e Carla são membros.
async function cenario() {
  const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
  const carla = await api.pessoa("Carla", "carla@email.com");
  await api.adicionar(ana.cookie, "carla@email.com");
  await api.ativar(carla.cookie, empresa.id);
  const hollow = await api.anunciar(ana.cookie, 9767, { rental_price: 9.9, sale_price: 79.9 });
  const stardew = await api.anunciar(ana.cookie, 654, { rental_price: 7.5 });
  const celeste = await api.anunciar(ana.cookie, 22121, { sale_price: 59.9 });
  return { empresa, ana, bruno, carla, hollow, stardew, celeste };
}

const comprar = (cookie, gameId) => api.esperar(201, "POST", "/purchases", { cookie, body: { game_id: gameId } });
const alugar = (cookie, gameId) => api.esperar(201, "POST", "/loans", { cookie, body: { game_id: gameId } });
const resumo = (lista) => lista.map((item) => `${item.position}. ${item.game.name} (${item.total})`);

describe("GET /games/ranking", () => {
  it("200: mais comprados e mais alugados dos últimos 7 dias, por anúncio, do maior para o menor", async () => {
    const { bruno, carla, hollow, stardew, celeste } = await cenario();
    await comprar(bruno.cookie, celeste.id);
    await comprar(carla.cookie, celeste.id);
    await comprar(bruno.cookie, hollow.id);
    await alugar(bruno.cookie, stardew.id);
    await alugar(carla.cookie, stardew.id);
    await alugar(carla.cookie, hollow.id);

    const res = await api.esperar(200, "GET", "/games/ranking", { cookie: bruno.cookie });
    assert.equal(res.corpo.days, 7);
    assert.deepEqual(resumo(res.corpo.most_purchased), ["1. Celeste (2)", "2. Hollow Knight (1)"]);
    assert.deepEqual(resumo(res.corpo.most_rented), ["1. Stardew Valley (2)", "2. Hollow Knight (1)"]);
    assert.deepEqual(res.corpo.most_purchased[0].game, {
      id: celeste.id,
      name: "Celeste",
      cover_url: celeste.cover_url,
      rental_price: null,
      sale_price: 59.9,
      owner: celeste.owner,
    });
  });

  it("o que tem mais de 7 dias não conta; empate fica em ordem de nome", async () => {
    const { bruno, carla, hollow, celeste } = await cenario();
    await comprar(bruno.cookie, celeste.id);
    const antiga = (await comprar(carla.cookie, celeste.id)).corpo;
    await comprar(bruno.cookie, hollow.id);
    const compra = api.controle.compras.get(antiga.id);
    compra.purchased_at = new Date(Date.now() - 8 * DIA);

    const res = await api.esperar(200, "GET", "/games/ranking", { cookie: bruno.cookie });
    assert.deepEqual(resumo(res.corpo.most_purchased), ["1. Celeste (1)", "2. Hollow Knight (1)"]);
  });

  it("anúncio retirado sai do ranking; outra empresa tem o seu", async () => {
    const { ana, bruno, celeste } = await cenario();
    await comprar(bruno.cookie, celeste.id);
    await api.esperar(204, "DELETE", `/games/${celeste.id}`, { cookie: ana.cookie });
    const res = await api.esperar(200, "GET", "/games/ranking", { cookie: ana.cookie });
    assert.deepEqual(res.corpo.most_purchased, []);

    const zeca = await api.pessoa("Zeca", "zeca@email.com");
    await api.criarEmpresa(zeca.cookie, "Clube do Cartucho");
    const doClube = await api.esperar(200, "GET", "/games/ranking", { cookie: zeca.cookie });
    assert.deepEqual([doClube.corpo.most_purchased, doClube.corpo.most_rented], [[], []]);
  });

  it("cada compra conta no anúncio certo (12 compras em 4 anúncios)", async () => {
    const { empresa, ana } = await api.empresaComAdminEMembro();
    const jogos = [];
    for (const rawgId of [9767, 654, 22121, 777]) {
      jogos.push(await api.anunciar(ana.cookie, rawgId, { sale_price: 10 }));
    }
    for (let i = 0; i < 12; i++) {
      const p = await api.pessoa(`P${i}`, `p${i}@email.com`);
      await api.adicionar(ana.cookie, `p${i}@email.com`);
      await api.ativar(p.cookie, empresa.id);
      await comprar(p.cookie, jogos[i % jogos.length].id);
    }
    const res = await api.esperar(200, "GET", "/games/ranking", { cookie: ana.cookie });
    assert.equal(res.corpo.most_purchased.length, 4);
    assert.deepEqual(
      res.corpo.most_purchased.map((item) => item.total),
      [3, 3, 3, 3]
    );
  });

  it("400: não aceita filtros; 401 sem login; 403 sem empresa ativa", async () => {
    const { ana } = await cenario();
    assert.equal((await api.chamar("GET", "/games/ranking?days=30", { cookie: ana.cookie })).status, 400);
    assert.equal((await api.chamar("GET", "/games/ranking")).status, 401);
    const { cookie } = await api.pessoa("Zé", "ze@email.com");
    assert.equal((await api.chamar("GET", "/games/ranking", { cookie })).corpo.error.code, "NO_ACTIVE_COMPANY");
  });
});

describe("descrição do anúncio", () => {
  it("POST /games: sem description, vale a do RAWG; com ela, a do admin (sem espaços nas pontas)", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const doRawg = await api.anunciar(ana.cookie, 9767);
    assert.match(doRawg.description, /^Forge your own path/);

    const res = await api.esperar(201, "POST", "/games", {
      cookie: ana.cookie,
      body: { rawg_id: 654, rental_price: 7.5, description: "  Cuide da fazenda do seu avô.  " },
    });
    assert.equal(res.corpo.description, "Cuide da fazenda do seu avô.");
  });

  it("POST /games: description vazia ou null também usa a do RAWG", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const vazia = await api.esperar(201, "POST", "/games", { cookie: ana.cookie, body: { rawg_id: 654, rental_price: 7.5, description: "   " } });
    assert.match(vazia.corpo.description, /grandfather/);
    const nula = await api.esperar(201, "POST", "/games", { cookie: ana.cookie, body: { rawg_id: 22121, sale_price: 9, description: null } });
    assert.match(nula.corpo.description, /Madeline/);
  });

  it("PATCH /games/:id: o dono (ou admin) troca a descrição; null deixa sem; os preços ficam", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767, { rental_price: 9.9, sale_price: 79.9 });
    const nova = await api.esperar(200, "PATCH", `/games/${jogo.id}`, {
      cookie: ana.cookie,
      body: { description: "Explore um reino em ruínas." },
    });
    assert.equal(nova.corpo.description, "Explore um reino em ruínas.");
    assert.equal(nova.corpo.rental_price, 9.9);

    const junto = await api.esperar(200, "PATCH", `/games/${jogo.id}`, {
      cookie: ana.cookie,
      body: { description: null, sale_price: 69.9 },
    });
    assert.equal(junto.corpo.description, null);
    assert.equal(junto.corpo.sale_price, 69.9);
  });

  it("PATCH /games/:id: 403 para membro que não é dono nem admin", async () => {
    const { ana, bruno } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    const res = await api.chamar("PATCH", `/games/${jogo.id}`, { cookie: bruno.cookie, body: { description: "x" } });
    assert.equal(res.status, 403);
  });

  it("400: description que não é texto ou passa de 5000 caracteres", async () => {
    const { ana } = await api.empresaComAdminEMembro();
    const jogo = await api.anunciar(ana.cookie, 9767);
    for (const description of [42, ["a"], "a".repeat(5001)]) {
      const patch = await api.chamar("PATCH", `/games/${jogo.id}`, { cookie: ana.cookie, body: { description } });
      assert.equal(patch.status, 400);
      assert.equal(patch.corpo.error.details[0].field, "description");
      const post = await api.chamar("POST", "/games", { cookie: ana.cookie, body: { rawg_id: 654, rental_price: 5, description } });
      assert.equal(post.status, 400);
    }
    const exata = await api.chamar("PATCH", `/games/${jogo.id}`, { cookie: ana.cookie, body: { description: "a".repeat(5000) } });
    assert.equal(exata.status, 200);
  });
});
