// Coluna "Anunciar jogo": busca no RAWG (pela API, que guarda a chave), escolha do
// jogo e preços. Nome, lançamento, capa e gêneros vêm do RAWG, não são digitados.

import { el, porId, executando, montarPaginacao, criarCapa } from "./dom.js";
import { lerPrecos } from "./regras.js";
import { ano } from "./formato.js";

const POR_PAGINA_RAWG = 20; // fixo no RAWG

export function criarAnuncio(ctx, { aoAnunciar }) {
  const formBusca = porId("form-busca-rawg");
  const campoBusca = porId("busca-rawg");
  const erroBusca = porId("rawg-erro");
  const resultados = porId("resultados-rawg");
  const paginacao = porId("paginacao-rawg");
  const formAnuncio = porId("form-anuncio");
  const escolhidoBox = porId("anuncio-escolhido");
  const erroAnuncio = porId("anuncio-erro");
  const caixaAluguel = porId("oferecer-aluguel");
  const campoAluguel = porId("valor-aluguel");
  const caixaVenda = porId("oferecer-venda");
  const campoVenda = porId("valor-venda");

  let busca = { termo: "", page: 1 };
  let escolhido = null;

  function reiniciar() {
    busca = { termo: "", page: 1 };
    escolhido = null;
    formBusca.reset();
    erroBusca.textContent = "";
    resultados.replaceChildren();
    paginacao.hidden = true;
    limparAnuncio();
  }

  // ---------- Busca no RAWG ----------

  formBusca.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const termo = campoBusca.value.trim();
    if (termo.length < 2) {
      erroBusca.textContent = "Digite pelo menos 2 letras do nome.";
      campoBusca.focus();
      return;
    }
    busca = { termo, page: 1 };
    executando(formBusca.querySelector("button[type=submit]"), buscar);
  });

  async function buscar() {
    erroBusca.textContent = "";
    resultados.setAttribute("aria-busy", "true");
    try {
      const pagina = await ctx.api.buscarNoRawg(busca.termo, busca.page);
      resultados.replaceChildren(...pagina.data.map(criarResultado));
      if (pagina.data.length === 0) {
        erroBusca.textContent = "Nenhum jogo encontrado no RAWG com esse nome.";
      }
      montarPaginacao(paginacao, { page: pagina.page, limit: POR_PAGINA_RAWG, total: pagina.total }, (page) => {
        busca.page = page;
        buscar();
      });
    } catch (erro) {
      ctx.tratarErro(erro, erroBusca);
    } finally {
      resultados.removeAttribute("aria-busy");
    }
  }

  function criarResultado(jogo) {
    const lancamento = ano(jogo.released_at);
    const botao = el(
      "button",
      {
        type: "button",
        class: "resultado",
        disabled: jogo.already_listed,
        title: jogo.already_listed ? "Você já anuncia (ou já anunciou) este jogo nesta empresa." : null,
      },
      criarCapa(jogo.name, jogo.cover_url, "resultado__capa"),
      el(
        "span",
        { class: "resultado__texto" },
        el("strong", {}, jogo.name),
        el("span", { class: "texto-suave" }, jogo.already_listed ? "Você já anuncia" : lancamento || "Sem data")
      )
    );
    botao.addEventListener("click", () => escolher(jogo));
    return el("li", {}, botao);
  }

  // ---------- Escolha e preços ----------

  function escolher(jogo) {
    escolhido = jogo;
    const lancamento = ano(jogo.released_at);
    escolhidoBox.replaceChildren(
      criarCapa(jogo.name, jogo.cover_url, "escolhido__capa"),
      el("div", {}, el("strong", {}, jogo.name), el("p", { class: "texto-suave texto-pequeno" }, lancamento ? "Lançado em " + lancamento : "Sem data de lançamento"))
    );
    formBusca.hidden = true;
    resultados.hidden = true;
    paginacao.hidden = true;
    erroBusca.textContent = "";
    formAnuncio.hidden = false;
    (caixaAluguel.checked ? campoAluguel : campoVenda).focus();
  }

  function limparAnuncio() {
    formAnuncio.reset();
    sincronizarModalidades();
    erroAnuncio.textContent = "";
    formAnuncio.hidden = true;
    formBusca.hidden = false;
    resultados.hidden = false;
    for (const campo of [caixaAluguel, campoAluguel, campoVenda]) {
      campo.classList.remove("invalido");
    }
  }

  porId("anuncio-trocar").addEventListener("click", () => {
    escolhido = null;
    limparAnuncio();
    paginacao.hidden = paginacao.childElementCount === 0;
    campoBusca.focus();
  });

  // O campo de valor só fica ativo quando a modalidade está marcada.
  function sincronizarModalidades() {
    campoAluguel.disabled = !caixaAluguel.checked;
    campoVenda.disabled = !caixaVenda.checked;
    if (!caixaAluguel.checked) {
      campoAluguel.value = "";
    }
    if (!caixaVenda.checked) {
      campoVenda.value = "";
    }
  }
  caixaAluguel.addEventListener("change", sincronizarModalidades);
  caixaVenda.addEventListener("change", sincronizarModalidades);

  formAnuncio.addEventListener("submit", (evento) => {
    evento.preventDefault();
    for (const campo of [caixaAluguel, campoAluguel, campoVenda]) {
      campo.classList.remove("invalido");
    }
    const lido = lerPrecos({
      aluguel: caixaAluguel.checked ? campoAluguel.value : null,
      venda: caixaVenda.checked ? campoVenda.value : null,
    });
    if (!lido.ok) {
      const campo = !caixaAluguel.checked && !caixaVenda.checked ? caixaAluguel : lido.campo === "venda" ? campoVenda : campoAluguel;
      campo.classList.add("invalido");
      campo.focus();
      erroAnuncio.textContent = lido.mensagem;
      return;
    }
    erroAnuncio.textContent = "";
    const jogo = escolhido;
    executando(formAnuncio.querySelector("button[type=submit]"), async () => {
      try {
        await ctx.api.anunciar({ rawg_id: jogo.rawg_id, ...lido.precos });
        ctx.avisar(jogo.name + " anunciado na vitrine.");
        reiniciar();
        await aoAnunciar();
      } catch (erro) {
        ctx.tratarErro(erro, erroAnuncio);
      }
    });
  });

  sincronizarModalidades();
  return { reiniciar };
}
