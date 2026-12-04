// Visão "Membros" (só admin): quem participa da empresa ativa e com qual papel.

import { el, porId, executando, botaoComConfirmacao, montarPaginacao, etiqueta } from "./dom.js";
import { PAPEL } from "./regras.js";
import { data } from "./formato.js";

const POR_PAGINA = 50;

export function criarMembros(ctx) {
  const lista = porId("lista-membros");
  const paginacao = porId("paginacao-membros");
  const form = porId("form-membro");
  const erro = porId("membro-erro");
  let page = 1;

  function reiniciar() {
    page = 1;
    form.reset();
    erro.textContent = "";
  }

  async function abrir() {
    lista.setAttribute("aria-busy", "true");
    try {
      const pagina = await ctx.api.membros({ page, limit: POR_PAGINA });
      lista.replaceChildren(...pagina.data.map(criarItem));
      montarPaginacao(paginacao, pagina, (nova) => {
        page = nova;
        abrir();
      });
    } catch (e) {
      ctx.tratarErro(e);
    } finally {
      lista.removeAttribute("aria-busy");
    }
  }

  function criarItem(membro) {
    const souEu = membro.user_id === ctx.usuarioId();
    const seletor = el(
      "select",
      { "aria-label": "Papel de " + membro.name, disabled: souEu, title: souEu ? "Um admin não tira o próprio papel de admin." : null },
      ...Object.entries(PAPEL).map(([valor, texto]) => el("option", { value: valor, selected: membro.role === valor }, texto))
    );
    seletor.addEventListener("change", () => mudarPapel(membro, seletor));

    return el(
      "li",
      { class: "registro registro--linha" },
      el(
        "div",
        { class: "registro__principal" },
        el("strong", {}, souEu ? membro.name + " (você)" : membro.name),
        membro.is_suspended ? etiqueta("Suspensão: pagamento em atraso", "atraso") : null
      ),
      el("span", { class: "texto-suave" }, membro.email + " · desde " + data(membro.joined_at)),
      el(
        "div",
        { class: "registro__acoes" },
        seletor,
        botaoComConfirmacao(souEu ? "Sair da empresa" : "Remover", "Confirmar", "botao--perigo", () => remover(membro, souEu))
      )
    );
  }

  async function mudarPapel(membro, seletor) {
    seletor.disabled = true;
    try {
      await ctx.api.mudarPapel(membro.user_id, seletor.value);
      ctx.avisar(membro.name + " agora é " + PAPEL[seletor.value].toLowerCase() + ".");
      membro.role = seletor.value;
    } catch (e) {
      seletor.value = membro.role;
      ctx.tratarErro(e);
    } finally {
      seletor.disabled = false;
    }
  }

  async function remover(membro, souEu) {
    try {
      await ctx.api.removerMembro(membro.user_id);
      if (souEu) {
        // Saiu da empresa ativa: a sessão fica sem empresa, e a página pede outra.
        ctx.avisar("Você saiu da empresa.");
        await ctx.recarregarConta();
        return;
      }
      ctx.avisar(membro.name + " não participa mais da empresa.");
      await abrir();
    } catch (e) {
      ctx.tratarErro(e);
    }
  }

  form.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const email = porId("membro-email").value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      erro.textContent = "Informe o e-mail da conta.";
      return;
    }
    erro.textContent = "";
    executando(form.querySelector("button[type=submit]"), async () => {
      try {
        const membro = await ctx.api.adicionarMembro(email, porId("membro-papel").value);
        ctx.avisar(membro.name + " agora participa da empresa.");
        form.reset();
        await abrir();
      } catch (e) {
        ctx.tratarErro(e, erro);
      }
    });
  });

  return { reiniciar, abrir };
}
