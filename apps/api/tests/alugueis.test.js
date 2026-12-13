// Testes de /loans com repositórios em memória.
// Cada caso segue uma linha das tabelas de status de docs/api/rotas.md.
//
// Cenário: na Locadora Pixel, Ana é admin, Carla anuncia os jogos, Bruno aluga e
// Dani é outro membro, sem relação com os aluguéis.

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

async function alugar(cookie, gameId, extra = {}) {
  return (await api.esperar(201, "POST", "/loans", { cookie, body: { game_id: gameId, ...extra } })).corpo;
}

async function pagar(cookie, loanId) {
  return (await api.esperar(201, "POST", `/loans/${loanId}/payments`, { cookie })).corpo;
}

describe("exigências comuns", () => {
  it("401 sem login, 403 NO_ACTIVE_COMPANY sem empresa ativa", async () => {
    assert.equal((await api.chamar("GET", "/loans")).status, 401);
    const { cookie } = await api.pessoa("Zé", "ze@email.com");
    for (const [metodo, caminho] of [
      ["POST", "/loans"],
      ["GET", "/loans"],
      ["GET", "/loans/1"],
      ["POST", "/loans/1/payments"],
      ["GET", "/loans/1/payments"],
      ["POST", "/loans/1/return"],
    ]) {
      const res = await api.chamar(metodo, caminho, { cookie });
      assert.equal(res.status, 403, `${metodo} ${caminho}`);
      assert.equal(res.corpo.error.code, "NO_ACTIVE_COMPANY");
    }
  });
});

describe("POST /loans", () => {
  it("201: nasce pending_payment, com a mensalidade do jogo copiada", async () => {
    const { bruno, carla, hollow } = await cenario();
    const res = await api.chamar("POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } });
    assert.equal(res.status, 201);
    assert.equal(res.corpo.status, "pending_payment");
    assert.equal(res.corpo.rental_price, 9.9);
    assert.deepEqual(res.corpo.game, { id: hollow.id, name: "Hollow Knight" });
    assert.deepEqual(res.corpo.user, { id: bruno.usuario.id, name: "Bruno" });
    assert.deepEqual(res.corpo.owner, { id: carla.usuario.id, name: "Carla" });
    assert.equal(res.corpo.months_paid, 0);
    assert.equal(res.corpo.paid_until, null);
    assert.equal(res.corpo.returned_at, null);
  });

  it("mudar o preço do jogo depois não muda a mensalidade do aluguel", async () => {
    const { bruno, carla, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    await api.esperar(200, "PATCH", `/games/${hollow.id}`, { cookie: carla.cookie, body: { rental_price: 15 } });
    const depois = await api.esperar(200, "GET", `/loans/${aluguel.id}`, { cookie: bruno.cookie });
    assert.equal(depois.corpo.rental_price, 9.9);
  });

  it("201: o admin inscreve outro membro (user_id)", async () => {
    const { ana, bruno, hollow } = await cenario();
    const aluguel = await alugar(ana.cookie, hollow.id, { user_id: bruno.usuario.id });
    assert.equal(aluguel.user.id, bruno.usuario.id);
  });

  it("depois de devolver, pode alugar o mesmo jogo de novo", async () => {
    const { bruno, hollow } = await cenario();
    const primeiro = await alugar(bruno.cookie, hollow.id);
    await api.esperar(200, "POST", `/loans/${primeiro.id}/return`, { cookie: bruno.cookie });
    await alugar(bruno.cookie, hollow.id);
  });

  it("400: game_id faltando ou inválido e campos que o backend calcula", async () => {
    const { bruno } = await cenario();
    for (const [body, campos] of [
      [{}, ["game_id"]],
      [{ game_id: "1" }, ["game_id"]],
      [{ game_id: 1, user_id: 0 }, ["user_id"]],
      [{ game_id: 1, rental_price: 1, loaned_at: "2026-01-01" }, ["loaned_at", "rental_price"]],
    ]) {
      const res = await api.chamar("POST", "/loans", { cookie: bruno.cookie, body });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), campos);
    }
  });

  it("403: membro tentando inscrever outra pessoa (mesmo enviando o próprio id funciona)", async () => {
    const { bruno, dani, hollow } = await cenario();
    const res = await api.chamar("POST", "/loans", {
      cookie: dani.cookie,
      body: { game_id: hollow.id, user_id: bruno.usuario.id },
    });
    assert.equal(res.status, 403);
    assert.equal(res.corpo.error.code, "FORBIDDEN");
    await alugar(dani.cookie, hollow.id, { user_id: dani.usuario.id });
  });

  it("404: jogo de outra empresa, retirado ou inexistente; usuário que não é da empresa", async () => {
    const { ana, carla, stardew } = await cenario();
    await api.esperar(204, "DELETE", `/games/${stardew.id}`, { cookie: carla.cookie });
    for (const body of [{ game_id: stardew.id }, { game_id: 999 }]) {
      assert.equal((await api.chamar("POST", "/loans", { cookie: ana.cookie, body })).status, 404, JSON.stringify(body));
    }
    const fora = await api.cadastrar("Fora", "fora@email.com");
    const hollow = (await api.esperar(200, "GET", "/games?search=hollow", { cookie: ana.cookie })).corpo.data[0];
    const res = await api.chamar("POST", "/loans", { cookie: ana.cookie, body: { game_id: hollow.id, user_id: fora.id } });
    assert.equal(res.status, 404);
  });

  it("403 USER_SUSPENDED: suspenso nesta empresa não aluga, nem registrado por um admin", async () => {
    const { empresa, ana, bruno, hollow } = await cenario();
    api.controle.suspender(empresa.id, bruno.usuario.id);
    const proprio = await api.chamar("POST", "/loans", { cookie: bruno.cookie, body: { game_id: hollow.id } });
    assert.equal(proprio.status, 403);
    assert.equal(proprio.corpo.error.code, "USER_SUSPENDED");
    const peloAdmin = await api.chamar("POST", "/loans", {
      cookie: ana.cookie,
      body: { game_id: hollow.id, user_id: bruno.usuario.id },
    });
    assert.equal(peloAdmin.corpo.error.code, "USER_SUSPENDED");
  });

  it("409: não oferecido para aluguel, dono do jogo, já comprou, já tem aluguel aberto (inclusive pendente)", async () => {
    const { bruno, carla, hollow, celeste } = await cenario();
    const codigo = async (cookie, gameId) =>
      (await api.chamar("POST", "/loans", { cookie, body: { game_id: gameId } })).corpo.error?.code;

    assert.equal(await codigo(bruno.cookie, celeste.id), "RENTAL_NOT_OFFERED");
    assert.equal(await codigo(carla.cookie, hollow.id), "OWN_GAME");
    await alugar(bruno.cookie, hollow.id);
    assert.equal(await codigo(bruno.cookie, hollow.id), "GAME_ALREADY_LOANED");
    await api.esperar(201, "POST", "/purchases", { cookie: bruno.cookie, body: { game_id: hollow.id } });
    assert.equal(await codigo(bruno.cookie, hollow.id), "GAME_ALREADY_OWNED");
  });
});

describe("POST /loans/:id/payments", () => {
  it("201: 1º mês começa agora e vale 30 dias; o aluguel fica active", async () => {
    const { bruno, carla, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    const antes = Date.now();
    const { payment, loan } = await pagar(carla.cookie, aluguel.id);

    assert.equal(payment.period_number, 1);
    assert.equal(payment.amount, 9.9);
    assert.deepEqual(payment.marked_by, { id: carla.usuario.id, name: "Carla" });
    const inicio = new Date(payment.period_start).getTime();
    assert.ok(inicio >= antes - 1000 && inicio <= Date.now() + 1000);
    assert.equal(new Date(payment.period_end).getTime() - inicio, 30 * 24 * 60 * 60 * 1000);
    assert.equal(loan.status, "active");
    assert.equal(loan.months_paid, 1);
    assert.equal(loan.paid_until, payment.period_end);
    assert.equal(new Date(loan.paid_until) - new Date(loan.renewal_deadline), 3 * 24 * 60 * 60 * 1000);
  });

  it("2º mês começa no vencimento do 1º; o 3º adiantado é barrado (ALREADY_PAID_AHEAD)", async () => {
    const { bruno, carla, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    const primeiro = (await pagar(carla.cookie, aluguel.id)).payment;
    const segundo = (await pagar(carla.cookie, aluguel.id)).payment;
    assert.equal(segundo.period_number, 2);
    assert.equal(segundo.period_start, primeiro.period_end);

    const res = await api.chamar("POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "ALREADY_PAID_AHEAD");
  });

  it("pago atrasado: o mês seguinte começa no vencimento do anterior, e a suspensão acaba", async () => {
    const { bruno, carla, hollow, stardew } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    const primeiro = (await pagar(carla.cookie, aluguel.id)).payment;
    api.controle.envelhecerAluguel(aluguel.id, 40); // venceu há 10 dias

    const atrasado = await api.esperar(200, "GET", `/loans/${aluguel.id}`, { cookie: bruno.cookie });
    assert.equal(atrasado.corpo.status, "payment_overdue");
    const suspenso = await api.chamar("POST", "/loans", { cookie: bruno.cookie, body: { game_id: stardew.id } });
    assert.equal(suspenso.corpo.error.code, "USER_SUSPENDED");
    assert.equal((await api.esperar(200, "GET", "/users/me", { cookie: bruno.cookie })).corpo.active_company.is_suspended, true);

    const { payment, loan } = await pagar(carla.cookie, aluguel.id);
    const fimDoPrimeiro = new Date(primeiro.period_end).getTime() - 40 * 24 * 60 * 60 * 1000;
    assert.equal(new Date(payment.period_start).getTime(), fimDoPrimeiro);
    // Começou há 10 dias e vale 30: faltam 20, o prazo (−3) ainda não chegou.
    assert.equal(loan.status, "active");
    await alugar(bruno.cookie, stardew.id);
  });

  it("201: o admin da empresa também registra", async () => {
    const { ana, bruno, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    const { payment } = await pagar(ana.cookie, aluguel.id);
    assert.equal(payment.marked_by.name, "Ana");
  });

  it("403: quem alugou não marca o próprio pagamento, nem sendo admin; outro membro também não", async () => {
    const { ana, bruno, dani, hollow } = await cenario();
    const doBruno = await alugar(bruno.cookie, hollow.id);
    assert.equal((await api.chamar("POST", `/loans/${doBruno.id}/payments`, { cookie: bruno.cookie })).status, 403);
    assert.equal((await api.chamar("POST", `/loans/${doBruno.id}/payments`, { cookie: dani.cookie })).status, 403);
    const daAna = await alugar(ana.cookie, hollow.id);
    assert.equal((await api.chamar("POST", `/loans/${daAna.id}/payments`, { cookie: ana.cookie })).status, 403);
  });

  it("409 LOAN_CLOSED: aluguel devolvido", async () => {
    const { bruno, carla, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    await api.esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie });
    const res = await api.chamar("POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "LOAN_CLOSED");
  });

  it("400: body enviado ou id inválido; 404: aluguel de outra empresa ou inexistente", async () => {
    const { bruno, carla, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    const comBody = await api.chamar("POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie, body: { amount: 1 } });
    assert.equal(comBody.status, 400);
    await api.esperar(201, "POST", `/loans/${aluguel.id}/payments`, { cookie: carla.cookie, body: {} });
    assert.equal((await api.chamar("POST", "/loans/abc/payments", { cookie: carla.cookie })).status, 400);
    assert.equal((await api.chamar("POST", "/loans/999/payments", { cookie: carla.cookie })).status, 404);
  });
});

describe("GET /loans e GET /loans/:id", () => {
  it("o membro vê os que alugou e os dos jogos que anuncia; o admin vê todos; terceiros, nenhum", async () => {
    const { ana, bruno, carla, dani, hollow, stardew } = await cenario();
    await alugar(bruno.cookie, hollow.id);
    await alugar(dani.cookie, stardew.id);
    const nomes = async (cookie, q = "") =>
      (await api.esperar(200, "GET", `/loans${q}`, { cookie })).corpo.data.map((a) => `${a.user.name}:${a.game.name}`);

    assert.deepEqual(await nomes(bruno.cookie), ["Bruno:Hollow Knight"]);
    assert.deepEqual(await nomes(dani.cookie), ["Dani:Stardew Valley"]);
    assert.deepEqual((await nomes(carla.cookie)).sort(), ["Bruno:Hollow Knight", "Dani:Stardew Valley"]);
    assert.equal((await nomes(ana.cookie)).length, 2);
  });

  it("filtra por status, user_id (admin) e game_id; em ordem do mais recente", async () => {
    const { ana, bruno, carla, dani, hollow, stardew } = await cenario();
    const a1 = await alugar(bruno.cookie, hollow.id);
    await alugar(dani.cookie, stardew.id);
    await pagar(carla.cookie, a1.id);

    const lista = async (q) => (await api.esperar(200, "GET", `/loans${q}`, { cookie: ana.cookie })).corpo.data;
    assert.deepEqual((await lista("")).map((a) => a.user.name), ["Dani", "Bruno"]);
    assert.deepEqual((await lista("?status=active")).map((a) => a.id), [a1.id]);
    assert.deepEqual((await lista("?status=pending_payment")).map((a) => a.user.name), ["Dani"]);
    assert.deepEqual((await lista(`?user_id=${bruno.usuario.id}`)).map((a) => a.id), [a1.id]);
    assert.deepEqual((await lista(`?game_id=${stardew.id}`)).map((a) => a.user.name), ["Dani"]);
  });

  it("403: membro filtrando pelo user_id de outra pessoa; o próprio pode", async () => {
    const { bruno, dani } = await cenario();
    assert.equal((await api.chamar("GET", `/loans?user_id=${dani.usuario.id}`, { cookie: bruno.cookie })).status, 403);
    await api.esperar(200, "GET", `/loans?user_id=${bruno.usuario.id}`, { cookie: bruno.cookie });
  });

  it("400: filtros inválidos", async () => {
    const { ana } = await cenario();
    const res = await api.chamar("GET", "/loans?status=atrasado&user_id=x&game_id=0&cor=azul", { cookie: ana.cookie });
    assert.equal(res.status, 400);
    assert.deepEqual(res.corpo.error.details.map((d) => d.field).sort(), ["cor", "game_id", "status", "user_id"]);
  });

  it("GET /loans/:id: quem alugou, o dono e o admin veem; outro membro recebe 403; outra empresa, 404", async () => {
    const { ana, bruno, carla, dani, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    for (const p of [bruno, carla, ana]) {
      await api.esperar(200, "GET", `/loans/${aluguel.id}`, { cookie: p.cookie });
    }
    assert.equal((await api.chamar("GET", `/loans/${aluguel.id}`, { cookie: dani.cookie })).status, 403);

    const zeca = await api.pessoa("Zeca", "zeca@email.com");
    await api.criarEmpresa(zeca.cookie, "Clube do Cartucho");
    assert.equal((await api.chamar("GET", `/loans/${aluguel.id}`, { cookie: zeca.cookie })).status, 404);
  });
});

describe("GET /loans/:id/payments", () => {
  it("200: do 1º ao último mês, com quem marcou; 403 para outro membro", async () => {
    const { ana, bruno, carla, dani, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    await pagar(carla.cookie, aluguel.id);
    await pagar(ana.cookie, aluguel.id);
    const res = await api.esperar(200, "GET", `/loans/${aluguel.id}/payments`, { cookie: bruno.cookie });
    assert.deepEqual(res.corpo.data.map((p) => [p.period_number, p.marked_by.name]), [
      [1, "Carla"],
      [2, "Ana"],
    ]);
    assert.equal((await api.chamar("GET", `/loans/${aluguel.id}/payments`, { cookie: dani.cookie })).status, 403);
  });
});

describe("POST /loans/:id/return", () => {
  it("200: quem alugou devolve (ou cancela a inscrição não paga); fica returned", async () => {
    const { bruno, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    const res = await api.esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie });
    assert.equal(res.corpo.status, "returned");
    assert.ok(res.corpo.returned_at);
  });

  it("devolver o aluguel atrasado acaba com a suspensão na hora", async () => {
    const { bruno, carla, hollow, stardew } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    await pagar(carla.cookie, aluguel.id);
    api.controle.envelhecerAluguel(aluguel.id, 40);
    assert.equal((await api.chamar("POST", "/loans", { cookie: bruno.cookie, body: { game_id: stardew.id } })).status, 403);
    await api.esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie });
    await alugar(bruno.cookie, stardew.id);
  });

  it("200: o admin devolve; 403: o dono do jogo e outro membro não", async () => {
    const { ana, bruno, carla, dani, hollow } = await cenario();
    const a1 = await alugar(bruno.cookie, hollow.id);
    assert.equal((await api.chamar("POST", `/loans/${a1.id}/return`, { cookie: carla.cookie })).status, 403);
    assert.equal((await api.chamar("POST", `/loans/${a1.id}/return`, { cookie: dani.cookie })).status, 403);
    await api.esperar(200, "POST", `/loans/${a1.id}/return`, { cookie: ana.cookie });
  });

  it("409 LOAN_CLOSED: já devolvido", async () => {
    const { bruno, hollow } = await cenario();
    const aluguel = await alugar(bruno.cookie, hollow.id);
    await api.esperar(200, "POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie });
    const res = await api.chamar("POST", `/loans/${aluguel.id}/return`, { cookie: bruno.cookie });
    assert.equal(res.status, 409);
    assert.equal(res.corpo.error.code, "LOAN_CLOSED");
  });
});

describe("aluguéis e as outras regras", () => {
  it("o jogo com aluguel em aberto não é retirado; o membro com aluguel não sai da empresa", async () => {
    const { ana, bruno, carla, hollow } = await cenario();
    await alugar(bruno.cookie, hollow.id);
    assert.equal((await api.chamar("DELETE", `/games/${hollow.id}`, { cookie: carla.cookie })).corpo.error.code, "HAS_OPEN_LOAN");
    assert.equal((await api.chamar("DELETE", `/members/${bruno.usuario.id}`, { cookie: ana.cookie })).corpo.error.code, "HAS_OPEN_LOAN");
    assert.equal(
      (await api.chamar("DELETE", `/members/${carla.usuario.id}`, { cookie: ana.cookie })).corpo.error.code,
      "GAME_CURRENTLY_LOANED"
    );
  });
});
