// Visão "Vitrine": os jogos anunciados na empresa ativa, com filtros e paginação.
//
// Cada cartão mostra a situação de quem está logado (disponível, inscrito, alugado,
// em atraso, comprado ou dono) e só os botões que fazem sentido para ele.

import { el, porId, executando, botaoComConfirmacao, montarPaginacao, criarCapa, etiqueta } from "./dom.js";
import { situacaoDoJogo, lerPrecos } from "./regras.js";
import { reais, data, ano, plural } from "./formato.js";

const POR_PAGINA = 24;

export function criarVitrine(ctx) {
  const lista = porId("lista-jogos");
  const vazia = porId("lista-vazia");
  const contador = porId("contador");
  const paginacao = porId("paginacao-jogos");
  const campoBusca = porId("filtro-busca");
  const seletorGenero = porId("filtro-genero");
  const seletorOferta = porId("filtro-oferta");

  let filtros;
  let geracao = 0; // descarta respostas antigas quando o filtro muda no meio da busca

  function reiniciar() {
    filtros = { search: "", genre_id: "", offer: "", page: 1 };
    campoBusca.value = "";
    seletorOferta.value = "";
    seletorGenero.replaceChildren(
      el("option", { value: "" }, "Todos os gêneros"),
      ...ctx.estado.generos.map((g) => el("option", { value: g.id }, g.name))
    );
    porId("titulo-vitrine").textContent = "Vitrine · " + ctx.estado.conta.active_company.name;
  }

  async function abrir() {
    await carregar();
  }

  // O que a pessoa logada já alugou (em aberto) e comprou, para marcar os cartões.
  async function carregarMinhaSituacao() {
    const userId = ctx.usuarioId();
    const [pendentes, ativos, atrasados, compras] = await Promise.all([
      ctx.api.todas("/loans", { user_id: userId, status: "pending_payment" }),
      ctx.api.todas("/loans", { user_id: userId, status: "active" }),
      ctx.api.todas("/loans", { user_id: userId, status: "payment_overdue" }),
      ctx.api.todas("/purchases", { user_id: userId }),
    ]);
    return {
      alugueisAbertos: new Map([...pendentes, ...ativos, ...atrasados].map((a) => [a.game.id, a])),
      comprados: new Set(compras.map((c) => c.game.id)),
    };
  }

  async function carregar() {
    const minha = ++geracao;
    lista.setAttribute("aria-busy", "true");
    try {
      const [pagina, situacao] = await Promise.all([
        ctx.api.jogos({ ...filtros, limit: POR_PAGINA }),
        carregarMinhaSituacao(),
      ]);
      if (minha !== geracao) {
        return;
      }
      // Página que ficou vazia (ex.: retirou o último jogo dela): volta uma.
      if (pagina.data.length === 0 && filtros.page > 1) {
        filtros.page -= 1;
        await carregar();
        return;
      }
      renderizar(pagina, situacao);
    } catch (erro) {
      ctx.tratarErro(erro);
    } finally {
      lista.removeAttribute("aria-busy");
    }
  }

  function renderizar(pagina, situacao) {
    const contexto = {
      usuarioId: ctx.usuarioId(),
      papel: ctx.papel(),
      suspenso: ctx.suspenso(),
      ...situacao,
    };
    lista.replaceChildren(...pagina.data.map((jogo) => criarCartao(jogo, situacaoDoJogo(jogo, contexto))));

    const filtrando = filtros.search !== "" || filtros.genre_id !== "" || filtros.offer !== "";
    vazia.hidden = pagina.data.length > 0;
    vazia.textContent = filtrando
      ? "Nenhum jogo encontrado com esses filtros."
      : "Nenhum jogo anunciado nesta empresa ainda. Que tal anunciar o primeiro?";
    contador.textContent = plural(pagina.total, "jogo", "jogos");
    montarPaginacao(paginacao, pagina, (page) => {
      filtros.page = page;
      carregar();
      lista.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // ---------- Cartão do jogo ----------

  function criarCartao(jogo, situacao) {
    const generos = jogo.genres.map((g) => g.name).join(", ") || "Sem gênero";
    const lancamento = ano(jogo.released_at);
    const corpo = el(
      "div",
      { class: "jogo__corpo" },
      el("h3", { class: "jogo__nome", title: jogo.name }, jogo.name),
      el("p", { class: "jogo__genero" }, lancamento ? lancamento + " · " + generos : generos),
      situacao.tipo === "dono" ? null : el("p", { class: "jogo__dono" }, "Anunciado por " + jogo.owner.name),
      criarPrecos(jogo),
      criarStatus(situacao),
      criarAcoes(jogo, situacao)
    );
    return el("li", { class: "jogo" }, criarCapa(jogo.name, jogo.cover_url), corpo);
  }

  function criarPrecos(jogo) {
    const precos = el("div", { class: "jogo__precos" });
    if (jogo.rental_price !== null) {
      precos.append(preco("Alugar", reais(jogo.rental_price) + " / mês", "preco--aluguel"));
    }
    if (jogo.sale_price !== null) {
      precos.append(preco("Comprar", reais(jogo.sale_price), "preco--venda"));
    }
    return precos;
  }

  function preco(rotulo, valor, modificador) {
    return el("span", { class: "preco " + modificador }, el("span", { class: "preco__rotulo" }, rotulo), el("strong", {}, valor));
  }

  function criarStatus({ tipo, aluguel }) {
    switch (tipo) {
      case "dono":
        return etiqueta("Seu anúncio", "dono");
      case "comprado":
        return etiqueta("Seu (vitalício)", "comprado");
      case "pending_payment":
        return etiqueta("Inscrito · aguardando o 1º pagamento", "pendente");
      case "active":
        return etiqueta("Alugado por você até " + data(aluguel.paid_until), "alugado");
      case "payment_overdue":
        return etiqueta("Pagamento em atraso", "atraso");
      default:
        return etiqueta("Disponível", "disponivel");
    }
  }

  function criarAcoes(jogo, situacao) {
    const acoes = el("div", { class: "jogo__acoes" });

    for (const { acao, bloqueio } of situacao.acoes) {
      const botao = criarBotaoDeAcao(acao, jogo, situacao.aluguel);
      if (bloqueio) {
        botao.disabled = true;
        botao.title = bloqueio;
      }
      acoes.append(botao);
    }

    if (situacao.gerenciar) {
      const formPrecos = criarFormPrecos(jogo);
      acoes.append(
        el("button", {
          type: "button",
          class: "botao botao--perigo",
          "aria-expanded": "false",
          onclick: (evento) => {
            formPrecos.hidden = !formPrecos.hidden;
            evento.currentTarget.setAttribute("aria-expanded", String(!formPrecos.hidden));
            if (!formPrecos.hidden) {
              formPrecos.querySelector("input").focus();
            }
          },
        }, "Preços"),
        botaoComConfirmacao("Retirar", "Confirmar retirada", "botao--perigo", () => retirar(jogo)),
        formPrecos
      );
    }
    return acoes;
  }

  function criarBotaoDeAcao(acao, jogo, aluguel) {
    switch (acao) {
      case "alugar":
        return el("button", {
          type: "button",
          class: "botao botao--secundario",
          onclick: (evento) => executando(evento.currentTarget, () => alugar(jogo)),
        }, "Alugar");
      case "comprar":
        return botaoComConfirmacao(
          "Comprar",
          "Confirmar compra (" + reais(jogo.sale_price) + ")",
          "botao--compra",
          () => comprar(jogo, aluguel)
        );
      case "cancelar":
        return botaoComConfirmacao("Cancelar inscrição", "Confirmar cancelamento", "botao--secundario", () => devolver(aluguel, "Inscrição cancelada."));
      default:
        return botaoComConfirmacao("Devolver", "Confirmar devolução", "botao--secundario", () => devolver(aluguel, "Jogo devolvido."));
    }
  }

  // ---------- Ações ----------

  async function alugar(jogo) {
    try {
      await ctx.api.alugar(jogo.id);
      ctx.avisar("Inscrição feita em " + jogo.name + ". O aluguel começa quando o dono registrar o 1º pagamento.");
      await carregar();
    } catch (erro) {
      ctx.tratarErro(erro);
    }
  }

  async function comprar(jogo, aluguel) {
    try {
      await ctx.api.comprar(jogo.id);
      ctx.avisar(aluguel ? jogo.name + " agora é seu. O aluguel foi encerrado." : jogo.name + " agora é seu.");
      await carregar();
    } catch (erro) {
      ctx.tratarErro(erro);
    }
  }

  async function devolver(aluguel, mensagem) {
    try {
      await ctx.api.devolver(aluguel.id);
      ctx.avisar(mensagem);
      await ctx.recarregarConta(); // a suspensão pode ter acabado
      await carregar();
    } catch (erro) {
      ctx.tratarErro(erro);
    }
  }

  async function retirar(jogo) {
    try {
      await ctx.api.retirar(jogo.id);
      ctx.avisar("Anúncio de " + jogo.name + " retirado.");
      await carregar();
    } catch (erro) {
      ctx.tratarErro(erro);
    }
  }

  // Formulário de preços dentro do cartão. Campo vazio = modalidade não oferecida.
  function criarFormPrecos(jogo) {
    const idBase = "precos-" + jogo.id;
    const campoAluguel = el("input", { type: "number", id: idBase + "-aluguel", min: "0.01", step: "0.01", placeholder: "Não oferecido", value: jogo.rental_price ?? "" });
    const campoVenda = el("input", { type: "number", id: idBase + "-venda", min: "0.01", step: "0.01", placeholder: "Não oferecido", value: jogo.sale_price ?? "" });
    const erro = el("p", { class: "mensagem-erro", role: "alert" });
    const salvar = el("button", { type: "submit", class: "botao botao--primario" }, "Salvar preços");

    const form = el(
      "form",
      { class: "formulario precos-form", novalidate: true, hidden: true },
      el("div", { class: "campo" }, el("label", { for: campoAluguel.id }, "Aluguel por mês (R$)"), campoAluguel),
      el("div", { class: "campo" }, el("label", { for: campoVenda.id }, "Venda (R$)"), campoVenda),
      el("p", { class: "texto-suave texto-pequeno" }, "Deixe vazio para não oferecer."),
      erro,
      salvar
    );

    form.addEventListener("submit", (evento) => {
      evento.preventDefault();
      const lido = lerPrecos({
        aluguel: campoAluguel.value.trim() === "" ? null : campoAluguel.value,
        venda: campoVenda.value.trim() === "" ? null : campoVenda.value,
      });
      if (!lido.ok) {
        erro.textContent = lido.mensagem;
        (lido.campo === "venda" ? campoVenda : campoAluguel).focus();
        return;
      }
      erro.textContent = "";
      executando(salvar, async () => {
        try {
          await ctx.api.alterarPrecos(jogo.id, lido.precos);
          ctx.avisar("Preços de " + jogo.name + " atualizados.");
          await carregar();
        } catch (e) {
          ctx.tratarErro(e, erro);
        }
      });
    });
    return form;
  }

  // ---------- Filtros ----------

  let prazoBusca = null;
  function aplicarFiltros() {
    filtros.search = campoBusca.value.trim();
    filtros.genre_id = seletorGenero.value;
    filtros.offer = seletorOferta.value;
    filtros.page = 1;
    carregar();
  }
  campoBusca.addEventListener("input", () => {
    clearTimeout(prazoBusca);
    prazoBusca = setTimeout(aplicarFiltros, 350);
  });
  porId("form-filtros").addEventListener("submit", (evento) => {
    evento.preventDefault();
    clearTimeout(prazoBusca);
    aplicarFiltros();
  });
  seletorGenero.addEventListener("change", aplicarFiltros);
  seletorOferta.addEventListener("change", aplicarFiltros);

  return { reiniciar, abrir, carregar };
}
