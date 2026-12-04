// Visão "Compras": a biblioteca de quem compra e as vendas de quem anuncia.

import { el, porId, montarPaginacao } from "./dom.js";
import { reais, data } from "./formato.js";

const POR_PAGINA = 20;

export function criarCompras(ctx) {
  const lista = porId("lista-compras");
  const vazio = porId("compras-vazio");
  const paginacao = porId("paginacao-compras");
  let page = 1;

  function reiniciar() {
    page = 1;
  }

  async function abrir() {
    lista.setAttribute("aria-busy", "true");
    try {
      const pagina = await ctx.api.compras({ page, limit: POR_PAGINA });
      lista.replaceChildren(...pagina.data.map(criarItem));
      vazio.hidden = pagina.data.length > 0;
      vazio.textContent = "Nenhuma compra por aqui ainda.";
      montarPaginacao(paginacao, pagina, (nova) => {
        page = nova;
        abrir();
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

  function criarItem(compra) {
    return el(
      "li",
      { class: "registro" },
      el("div", { class: "registro__principal" }, el("strong", {}, compra.game.name), el("span", { class: "status status--comprado" }, "Vitalício")),
      el(
        "dl",
        { class: "registro__dados" },
        dado("Comprado por", nome(compra.user)),
        dado("Dono do jogo", nome(compra.owner)),
        dado("Valor", reais(compra.sale_price)),
        dado("Data", data(compra.purchased_at)),
        compra.loan_id ? dado("Origem", "Estava alugado: o aluguel foi encerrado na compra") : null
      )
    );
  }

  return { reiniciar, abrir };
}
