// Regras de tela da vitrine e dos aluguéis (js/regras.js), sem navegador.
//
// Cenário: Carla (id 4) anuncia os jogos, Bruno (id 3) aluga e compra, Ana (id 1) é admin.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { situacaoDoJogo, acoesDoAluguel, lerPrecos, mensagemDoErro } from "../js/regras.js";
import { ErroApi } from "../js/api.js";

const CARLA = 4;
const BRUNO = 3;
const ANA = 1;
const DIA = 24 * 60 * 60 * 1000;

function jogo(precos = {}) {
  return { id: 10, name: "Hollow Knight", owner: { id: CARLA, name: "Carla" }, rental_price: 9.9, sale_price: 79.9, ...precos };
}

function contexto(extra = {}) {
  return { usuarioId: BRUNO, papel: "member", suspenso: false, alugueisAbertos: new Map(), comprados: new Set(), ...extra };
}

const acoes = (situacao) => situacao.acoes.map((a) => a.acao);

describe("situacaoDoJogo", () => {
  it("disponível: alugar e comprar, conforme o que o dono oferece", () => {
    assert.deepEqual(acoes(situacaoDoJogo(jogo(), contexto())), ["alugar", "comprar"]);
    assert.deepEqual(acoes(situacaoDoJogo(jogo({ sale_price: null }), contexto())), ["alugar"]);
    assert.deepEqual(acoes(situacaoDoJogo(jogo({ rental_price: null }), contexto())), ["comprar"]);
    assert.equal(situacaoDoJogo(jogo(), contexto()).gerenciar, false);
  });

  it("o dono não aluga nem compra o próprio jogo, mas gerencia o anúncio", () => {
    const situacao = situacaoDoJogo(jogo(), contexto({ usuarioId: CARLA }));
    assert.equal(situacao.tipo, "dono");
    assert.deepEqual(situacao.acoes, []);
    assert.equal(situacao.gerenciar, true);
  });

  it("o admin gerencia o anúncio dos outros e continua podendo alugar", () => {
    const situacao = situacaoDoJogo(jogo(), contexto({ usuarioId: ANA, papel: "admin" }));
    assert.equal(situacao.gerenciar, true);
    assert.deepEqual(acoes(situacao), ["alugar", "comprar"]);
  });

  it("comprado: nenhum botão de aluguel ou compra", () => {
    const situacao = situacaoDoJogo(jogo(), contexto({ comprados: new Set([10]) }));
    assert.equal(situacao.tipo, "comprado");
    assert.deepEqual(situacao.acoes, []);
  });

  it("inscrição pendente: cancelar, e comprar continua possível", () => {
    const aluguel = { id: 5, status: "pending_payment" };
    const situacao = situacaoDoJogo(jogo(), contexto({ alugueisAbertos: new Map([[10, aluguel]]) }));
    assert.equal(situacao.tipo, "pending_payment");
    assert.equal(situacao.aluguel, aluguel);
    assert.deepEqual(acoes(situacao), ["cancelar", "comprar"]);
  });

  it("alugado: devolver, e comprar só se o jogo é vendido", () => {
    const abertos = new Map([[10, { id: 5, status: "active" }]]);
    assert.deepEqual(acoes(situacaoDoJogo(jogo(), contexto({ alugueisAbertos: abertos }))), ["devolver", "comprar"]);
    assert.deepEqual(acoes(situacaoDoJogo(jogo({ sale_price: null }), contexto({ alugueisAbertos: abertos }))), ["devolver"]);
  });

  it("suspenso: alugar e comprar ficam bloqueados (com o motivo), devolver não", () => {
    const livre = situacaoDoJogo(jogo(), contexto({ suspenso: true }));
    assert.ok(livre.acoes.every((a) => a.bloqueio && a.bloqueio.includes("suspensa")));

    const atrasado = situacaoDoJogo(jogo(), contexto({ suspenso: true, alugueisAbertos: new Map([[10, { id: 5, status: "payment_overdue" }]]) }));
    assert.equal(atrasado.tipo, "payment_overdue");
    assert.deepEqual(
      atrasado.acoes.map((a) => [a.acao, a.bloqueio !== null]),
      [["devolver", false], ["comprar", true]]
    );
  });
});

describe("acoesDoAluguel", () => {
  const agora = Date.parse("2026-12-04T12:00:00Z");
  function aluguel(extra = {}) {
    return { status: "active", user: { id: BRUNO }, owner: { id: CARLA }, months_paid: 1, paid_until: new Date(agora + 20 * DIA).toISOString(), ...extra };
  }
  const nomes = (lista) => lista.map((a) => a.acao);

  it("o dono do jogo registra o pagamento e não devolve", () => {
    assert.deepEqual(nomes(acoesDoAluguel(aluguel(), { usuarioId: CARLA, papel: "member", agora })), ["pagar"]);
  });

  it("quem alugou devolve (ou cancela, se pendente) e nunca marca o próprio pagamento", () => {
    assert.deepEqual(nomes(acoesDoAluguel(aluguel(), { usuarioId: BRUNO, papel: "member", agora })), ["devolver"]);
    const pendente = aluguel({ status: "pending_payment", months_paid: 0, paid_until: null });
    assert.deepEqual(nomes(acoesDoAluguel(pendente, { usuarioId: BRUNO, papel: "admin", agora })), ["cancelar"]);
  });

  it("o admin paga e devolve o aluguel dos outros", () => {
    assert.deepEqual(nomes(acoesDoAluguel(aluguel(), { usuarioId: ANA, papel: "admin", agora })), ["pagar", "devolver"]);
  });

  it("outro membro não faz nada; aluguel encerrado não tem ações", () => {
    assert.deepEqual(acoesDoAluguel(aluguel(), { usuarioId: 99, papel: "member", agora }), []);
    assert.deepEqual(acoesDoAluguel(aluguel({ status: "returned" }), { usuarioId: ANA, papel: "admin", agora }), []);
  });

  it("com um mês pago que ainda não começou, pagar vem bloqueado", () => {
    // paid_until daqui a 45 dias: o último mês começa daqui a 15 dias.
    const adiantado = aluguel({ months_paid: 2, paid_until: new Date(agora + 45 * DIA).toISOString() });
    const [pagar] = acoesDoAluguel(adiantado, { usuarioId: CARLA, papel: "member", agora });
    assert.match(pagar.bloqueio, /adiantado/);
    const [normal] = acoesDoAluguel(aluguel(), { usuarioId: CARLA, papel: "member", agora });
    assert.equal(normal.bloqueio, null);
  });
});

describe("lerPrecos", () => {
  it("aceita uma ou as duas modalidades, com vírgula ou ponto", () => {
    assert.deepEqual(lerPrecos({ aluguel: "9.90", venda: null }), { ok: true, precos: { rental_price: 9.9, sale_price: null } });
    assert.deepEqual(lerPrecos({ aluguel: "9,9", venda: "79.9" }), { ok: true, precos: { rental_price: 9.9, sale_price: 79.9 } });
    assert.deepEqual(lerPrecos({ aluguel: null, venda: "59" }), { ok: true, precos: { rental_price: null, sale_price: 59 } });
  });

  it("recusa nenhuma modalidade, valor vazio, zero, 3 casas, texto e acima do limite", () => {
    assert.equal(lerPrecos({ aluguel: null, venda: null }).ok, false);
    const casos = [
      [{ aluguel: "", venda: null }, "aluguel", /Informe/],
      [{ aluguel: "0", venda: null }, "aluguel", /maior que zero/],
      [{ aluguel: "9.999", venda: null }, "aluguel", /2 casas/],
      [{ aluguel: null, venda: "abc" }, "venda", /maior que zero/],
      [{ aluguel: null, venda: "100000000" }, "venda", /99\.999\.999,99/],
    ];
    for (const [entrada, campo, mensagem] of casos) {
      const lido = lerPrecos(entrada);
      assert.equal(lido.ok, false);
      assert.equal(lido.campo, campo);
      assert.match(lido.mensagem, mensagem);
    }
  });

  it("com as duas, a venda precisa ser maior que o aluguel", () => {
    const lido = lerPrecos({ aluguel: "10", venda: "10" });
    assert.equal(lido.ok, false);
    assert.equal(lido.campo, "venda");
  });
});

describe("mensagemDoErro", () => {
  it("usa a mensagem da API e junta os detalhes com o nome do campo em português", () => {
    const erro = new ErroApi(400, {
      error: { code: "VALIDATION_ERROR", message: "Dados inválidos.", details: [{ field: "password", message: "Mínimo de 8 caracteres." }] },
    });
    assert.equal(mensagemDoErro(erro), "Dados inválidos. Senha: Mínimo de 8 caracteres.");
    assert.equal(mensagemDoErro(new ErroApi(409, { error: { code: "OWN_GAME", message: "O dono não aluga." } })), "O dono não aluga.");
  });

  it("erro que não veio da API vira uma mensagem genérica", () => {
    assert.match(mensagemDoErro(new TypeError("x is undefined")), /Recarregue/);
  });
});
