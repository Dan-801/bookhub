// Visão "Aluguéis": a carteira de quem aluga e o controle de quem anuncia.
// O dono do jogo (ou um admin) registra cada mês pago; quem alugou devolve ou cancela.

import { el, porId, botaoComConfirmacao, montarPaginacao, etiqueta } from "./dom.js";
import { acoesDoAluguel, STATUS_ALUGUEL } from "./regras.js";
import { reais, data, plural } from "./formato.js";

const POR_PAGINA = 20;
const MODIFICADOR = { pending_payment: "pendente", active: "alugado", payment_overdue: "atraso", returned: "encerrado" };

export function criarAlugueis(ctx) {
  const lista = porId("lista-alugueis");
  const vazio = porId("alugueis-vazio");
  const paginacao = porId("paginacao-alugueis");
  const seletorStatus = porId("filtro-status");

  let filtros;

  function reiniciar() {
    filtros = { status: "", page: 1 };
    seletorStatus.value = "";
  }

  async function abrir() {
    await carregar();
  }

  async function carregar() {
    lista.setAttribute("aria-busy", "true");
    try {
      const pagina = await ctx.api.alugueis({ ...filtros, limit: POR_PAGINA });
      lista.replaceChildren(...pagina.data.map(criarItem));
      vazio.hidden = pagina.data.length > 0;
      vazio.textContent = filtros.status ? "Nenhum aluguel com esse status." : "Nenhum aluguel por aqui ainda.";
      montarPaginacao(paginacao, pagina, (page) => {
        filtros.page = page;
        carregar();
      });
    } catch (erro) {
      ctx.tratarErro(erro);
    } finally {
      lista.removeAttribute("aria-busy");
    }
  }

  function nome(pessoa) {
    return pessoa.id === ctx.usuarioId() ? pessoa.name + " (você)" : pessoa.name;
  }

  function dado(rotulo, valor) {
    return el("div", {}, el("dt", {}, rotulo), el("dd", {}, valor));
  }

  function criarItem(aluguel) {
    const dados = el(
      "dl",
      { class: "registro__dados" },
      dado("Alugado por", nome(aluguel.user)),
      dado("Dono do jogo", nome(aluguel.owner)),
      dado("Mensalidade", reais(aluguel.rental_price)),
      dado("Inscrição", data(aluguel.loaned_at)),
      dado("Meses pagos", String(aluguel.months_paid)),
      aluguel.paid_until ? dado("Pago até", data(aluguel.paid_until)) : null,
      aluguel.status === "active" || aluguel.status === "payment_overdue"
        ? dado("Pagar ou devolver até", data(aluguel.renewal_deadline))
        : null,
      aluguel.returned_at ? dado("Encerrado em", data(aluguel.returned_at)) : null
    );

    const meses = el("ol", { class: "registro__meses", hidden: true });
    const acoes = el("div", { class: "registro__acoes" });
    for (const { acao, bloqueio } of acoesDoAluguel(aluguel, { usuarioId: ctx.usuarioId(), papel: ctx.papel() })) {
      const botao = criarBotao(acao, aluguel);
      if (bloqueio) {
        botao.disabled = true;
        botao.title = bloqueio;
      }
      acoes.append(botao);
    }
    if (aluguel.months_paid > 0) {
      acoes.append(
        el("button", {
          type: "button",
          class: "botao botao--perigo",
          "aria-expanded": "false",
          onclick: (evento) => alternarMeses(evento.currentTarget, aluguel, meses),
        }, "Ver meses pagos")
      );
    }

    return el(
      "li",
      { class: "registro" + (aluguel.status === "payment_overdue" ? " registro--alerta" : "") },
      el("div", { class: "registro__principal" }, el("strong", {}, aluguel.game.name), etiqueta(STATUS_ALUGUEL[aluguel.status], MODIFICADOR[aluguel.status])),
      dados,
      acoes,
      meses
    );
  }

  function criarBotao(acao, aluguel) {
    if (acao === "pagar") {
      const qual = aluguel.months_paid === 0 ? "1º mês" : aluguel.months_paid + 1 + "º mês";
      return botaoComConfirmacao(
        "Registrar pagamento do " + qual,
        "Confirmar " + reais(aluguel.rental_price) + " recebido",
        "botao--compra",
        () => executar(() => ctx.api.pagar(aluguel.id), "Pagamento do " + qual + " de " + aluguel.game.name + " registrado.")
      );
    }
    if (acao === "cancelar") {
      return botaoComConfirmacao("Cancelar inscrição", "Confirmar cancelamento", "botao--secundario", () =>
        executar(() => ctx.api.devolver(aluguel.id), "Inscrição em " + aluguel.game.name + " cancelada.")
      );
    }
    return botaoComConfirmacao("Devolver", "Confirmar devolução", "botao--secundario", () =>
      executar(() => ctx.api.devolver(aluguel.id), aluguel.game.name + " devolvido.")
    );
  }

  async function executar(chamada, mensagem) {
    try {
      await chamada();
      ctx.avisar(mensagem);
      await ctx.recarregarConta(); // pagar ou devolver pode acabar com a suspensão
      await carregar();
    } catch (erro) {
      ctx.tratarErro(erro);
    }
  }

  async function alternarMeses(botao, aluguel, meses) {
    if (!meses.hidden) {
      meses.hidden = true;
      botao.setAttribute("aria-expanded", "false");
      botao.textContent = "Ver meses pagos";
      return;
    }
    try {
      const { data: pagamentos } = await ctx.api.pagamentos(aluguel.id);
      meses.replaceChildren(
        ...pagamentos.map((p) =>
          el(
            "li",
            {},
            p.period_number + "º mês: " + data(p.period_start) + " a " + data(p.period_end) + " · " + reais(p.amount),
            el("span", { class: "texto-suave" }, " · marcado por " + nome(p.marked_by) + " em " + data(p.paid_at))
          )
        )
      );
      meses.hidden = false;
      botao.setAttribute("aria-expanded", "true");
      botao.textContent = "Esconder meses (" + plural(pagamentos.length, "mês", "meses") + ")";
    } catch (erro) {
      ctx.tratarErro(erro);
    }
  }

  seletorStatus.addEventListener("change", () => {
    filtros.status = seletorStatus.value;
    filtros.page = 1;
    carregar();
  });

  return { reiniciar, abrir };
}
