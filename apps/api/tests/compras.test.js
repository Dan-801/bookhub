// Testes de /purchases com repositórios em memória.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.
//
// Cenário: na Locadora Pixel, Ana é admin, Carla anuncia os jogos, Bruno compra e
// Dani é outro membro.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { iniciarApi } from "./apoio/api.js";

let api;
beforeEach(async () => {
  api = await iniciarApi();
});
afterEach(() => api.fechar());

async function membroNovo(empresa, cookieAdmin, nome) {
  const email = `${nome.toLowerCase()}@email.com`;
  const p = await api.pessoa(nome, email);
  await api.adicionar(cookieAdmin, email);
  await api.ativar(p.cookie, empresa.id);
  return p;
}

async function cenario() {
  const { empresa, ana, bruno } = await api.empresaComAdminEMembro();
  const carla = await membroNovo(empresa, ana.cookie, "Carla");
  const dani = await membroNovo(empresa, ana.cookie, "Dani");
  // Só admin anuncia: Carla anuncia como admin e depois volta a ser membro, dona dos jogos.
  const { hollow, stardew, celeste } = await api.comoAdminTemporario(ana.cookie, carla, async () => ({
    hollow: await api.anunciar(carla.cookie, 9767, { rental_price: 9.9, sale_price: 79.9 }),
    stardew: await api.anunciar(carla.cookie, 654, { rental_price: 7.5 }),
    celeste: await api.anunciar(carla.cookie, 22121, { sale_price: 59.9 }),
  }));
  return { empresa, ana, bruno, carla, dani, hollow, stardew, celeste };
}

async function comprar(cookie, gameId, extra = {}) {
  return (await api.esperar(201, "POST", "/purchases", { cookie, body: { game_id: gameId, ...extra } })).corpo;
}

describe("POST /purchases", () => {
  it("201: compra direta, com o preço do dia copiado e sem loan_id", async () => {
    const { bruno, carla, celeste } = await cenario();
    const res = await api.chamar("POST", "/purchases", { cookie: bruno.cookie, body: { game_id: celeste.id } });
    assert.equal(res.status, 201);
    assert.equal(res.corpo.sale_price, 59.9);
    assert.equal(res.corpo.loan_id, null);
    assert.deepEqual(res.corpo.game, { id: celeste.id, name: "Celeste" });
    assert.deepEqual(res.corpo.owner, { id: carla.usuario.id, name: "Carla" });
    assert.ok(res.corpo.purchased_at);
  });

  it("alugou e depois comprou: a compra encerra o aluguel e guarda o loan_id", async () => {
    const { bruno, carla, hollow } = await cenario();
    const aluguel = (await api.esperar(201, "POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo;
    await api.esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });

    const compra = await comprar(bruno.cookie, hollow.id);
    assert.equal(compra.loan_id, aluguel.id);
    const depois = await api.esperar(200, "GET", `/loans/${aluguel.id}`, { cookie: bruno.cookie });
    assert.equal(depois.corpo.status, "returned");
    // Encerrado pela compra: nenhum mês novo pode ser cobrado.
    const pagar = await api.chamar("POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    assert.equal(pagar.corpo.error.code, "LOAN_CLOSED");
  });

  it("201: o admin registra a compra de outro membro", async () => {
    const { ana, bruno, celeste } = await cenario();
    const compra = await comprar(ana.cookie, celeste.id, { user_id: bruno.usuario.id });
    assert.equal(compra.user.id, bruno.usuario.id);
  });

  it("a compra continua valendo depois que o dono retira o anúncio", async () => {
    const { bruno, carla, celeste } = await cenario();
    const compra = await comprar(bruno.cookie, celeste.id);
    await api.esperar(204, "DELETE", `/games/${celeste.id}`, { cookie: carla.cookie });
    const res = await api.esperar(200, "GET", `/purchases/${compra.id}`, { cookie: bruno.cookie });
    assert.equal(res.corpo.game.name, "Celeste");
  });

  it("400: game_id faltando e campos que o backend calcula", async () => {
    const { bruno } = await cenario();
    const res = await api.chamar("POST", "/purchases", { cookie: bruno.cookie, body: { sale_price: 1, loan_id: 2 } });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["game_id", "loan_id", "sale_price"]);
  });

  it("403: membro registrando compra para outra pessoa", async () => {
    const { bruno, dani, celeste } = await cenario();
    const res = await api.chamar("POST", "/purchases", {
      cookie: dani.cookie,
      body: { game_id: celeste.id, user_id: bruno.usuario.id },
    });
    assert.equal(res.status, 403);
  });

  it("403 USER_SUSPENDED: suspenso não compra nenhum jogo, nem o do aluguel em atraso", async () => {
    const { bruno, carla, hollow, celeste } = await cenario();
    const aluguel = (await api.esperar(201, "POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo;
    await api.esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    api.controle.envelhecerAluguel(aluguel.id, 40);
    for (const jogo of [celeste, hollow]) {
      const res = await api.chamar("POST", "/purchases", { cookie: bruno.cookie, body: { game_id: jogo.id } });
      assert.equal(res.status, 403);
      assert.equal(res.corpo.error.code, "USER_SUSPENDED");
    }
  });

  it("a suspensão é por empresa: atrasado na Pixel, compra normalmente em outra empresa", async () => {
    const { bruno, carla, hollow } = await cenario();
    const aluguel = (await api.esperar(201, "POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } })).corpo;
    await api.esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    api.controle.envelhecerAluguel(aluguel.id, 40);

    const zeca = await api.pessoa("Zeca", "zeca@email.com");
    await api.criarEmpresa(zeca.cookie, "Clube do Cartucho");
    await api.adicionar(zeca.cookie, "bruno@email.com");
    const jogoDoClube = await api.anunciar(zeca.cookie, 22121, { sale_price: 49.9 });
    const clube = (await api.esperar(200, "GET", "/companies", { cookie: bruno.cookie })).corpo.data.find(
      (c) => c.name === "Clube do Cartucho"
    );
    await api.ativar(bruno.cookie, clube.id);
    await comprar(bruno.cookie, jogoDoClube.id);
  });

  it("404: jogo de outra empresa ou inexistente; usuário fora da empresa", async () => {
    const { ana, celeste } = await cenario();
    assert.equal((await api.chamar("POST", "/purchases", { cookie: ana.cookie, body: { game_id: 999 } })).status, 404);
    const fora = await api.cadastrar("Fora", "fora@email.com");
    const res = await api.chamar("POST", "/purchases", { cookie: ana.cookie, body: { game_id: celeste.id, user_id: fora.id } });
    assert.equal(res.status, 404);
  });

  it("409: não oferecido para venda, dono do jogo, já comprou", async () => {
    const { bruno, carla, stardew, celeste } = await cenario();
    const codigo = async (cookie, gameId) =>
      (await api.chamar("POST", "/purchases", { cookie, body: { game_id: gameId } })).corpo.error?.code;
    assert.equal(await codigo(bruno.cookie, stardew.id), "SALE_NOT_OFFERED");
    assert.equal(await codigo(carla.cookie, celeste.id), "OWN_GAME");
    await comprar(bruno.cookie, celeste.id);
    assert.equal(await codigo(bruno.cookie, celeste.id), "GAME_ALREADY_OWNED");
  });
});

describe("GET /purchases e GET /purchases/:id", () => {
  it("o membro vê as que fez e as dos jogos que anuncia; o admin vê todas; filtros e ordem", async () => {
    const { ana, bruno, carla, dani, hollow, celeste } = await cenario();
    await comprar(bruno.cookie, celeste.id);
    await comprar(dani.cookie, hollow.id);
    const nomes = async (cookie, q = "") =>
      (await api.esperar(200, "GET", `/purchases${q}`, { cookie })).corpo.data.map((c) => `${c.user.name}:${c.game.name}`);

    assert.deepEqual(await nomes(bruno.cookie), ["Bruno:Celeste"]);
    assert.deepEqual(await nomes(carla.cookie), ["Dani:Hollow Knight", "Bruno:Celeste"]);
    assert.deepEqual(await nomes(ana.cookie, `?user_id=${dani.usuario.id}`), ["Dani:Hollow Knight"]);
    assert.deepEqual(await nomes(ana.cookie, `?game_id=${celeste.id}`), ["Bruno:Celeste"]);
    assert.equal((await api.chamar("GET", `/purchases?user_id=${dani.usuario.id}`, { cookie: bruno.cookie })).status, 403);
    assert.equal((await api.chamar("GET", "/purchases?status=active", { cookie: ana.cookie })).status, 400);
  });

  it("GET /purchases/:id: quem comprou, o dono e o admin veem; outro membro, 403; outra empresa, 404", async () => {
    const { ana, bruno, carla, dani, celeste } = await cenario();
    const compra = await comprar(bruno.cookie, celeste.id);
    for (const p of [bruno, carla, ana]) {
      await api.esperar(200, "GET", `/purchases/${compra.id}`, { cookie: p.cookie });
    }
    assert.equal((await api.chamar("GET", `/purchases/${compra.id}`, { cookie: dani.cookie })).status, 403);
    const zeca = await api.pessoa("Zeca", "zeca@email.com");
    await api.criarEmpresa(zeca.cookie, "Clube do Cartucho");
    assert.equal((await api.chamar("GET", `/purchases/${compra.id}`, { cookie: zeca.cookie })).status, 404);
    assert.equal((await api.chamar("GET", "/purchases/abc", { cookie: ana.cookie })).status, 400);
  });
});
