// Ajudantes para montar a tela.
//
// O texto que vem da API entra sempre como texto (nunca como HTML), então um nome
// de jogo com "<script>" aparece escrito na tela e não roda.

// el("button", { class: "botao", onclick: fn }, "Texto") cria o elemento com os atributos e filhos.
// Atributo com valor false, null ou undefined fica de fora; true vira atributo vazio (disabled).
export function el(tag, atributos = {}, ...filhos) {
  const elemento = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === false || valor === null || valor === undefined) {
      continue;
    }
    if (nome === "class") {
      elemento.className = valor;
    } else if (nome.startsWith("on")) {
      elemento.addEventListener(nome.slice(2), valor);
    } else {
      elemento.setAttribute(nome, valor === true ? "" : String(valor));
    }
  }
  elemento.append(...filhos.flat().filter((filho) => filho !== null && filho !== undefined && filho !== false));
  return elemento;
}

export function porId(id) {
  return document.getElementById(id);
}

// Desativa o botão enquanto a chamada à API não termina, para não enviar duas vezes.
export async function executando(botao, tarefa) {
  if (botao.disabled) {
    return;
  }
  botao.disabled = true;
  botao.setAttribute("aria-busy", "true");
  try {
    await tarefa();
  } finally {
    if (botao.isConnected) {
      botao.disabled = false;
      botao.removeAttribute("aria-busy");
    }
  }
}

// Botão para ação sem volta (comprar, devolver, retirar): o 1º clique pede confirmação,
// e só o 2º clique, em até 5 segundos, executa. Evita a caixa de diálogo do navegador.
export function botaoComConfirmacao(texto, textoConfirmar, classe, acao) {
  let prazo = null;
  const botao = el("button", { type: "button", class: "botao " + classe }, texto);

  function voltar() {
    clearTimeout(prazo);
    prazo = null;
    botao.textContent = texto;
    botao.classList.remove("botao--confirmar");
  }

  botao.addEventListener("click", () => {
    if (prazo === null) {
      botao.textContent = textoConfirmar;
      botao.classList.add("botao--confirmar");
      prazo = setTimeout(voltar, 5000);
      return;
    }
    voltar();
    executando(botao, acao);
  });
  return botao;
}

// Botões "Anterior" e "Próxima" de uma lista paginada ({ page, limit, total }).
export function montarPaginacao(container, { page, limit, total }, aoMudar) {
  const paginas = Math.max(1, Math.ceil(total / limit));
  container.replaceChildren();
  container.hidden = paginas <= 1;
  if (paginas <= 1) {
    return;
  }
  container.append(
    el("button", { type: "button", class: "botao botao--secundario", disabled: page <= 1, onclick: () => aoMudar(page - 1) }, "Anterior"),
    el("span", { class: "paginacao__texto" }, "Página " + page + " de " + paginas),
    el("button", { type: "button", class: "botao botao--secundario", disabled: page >= paginas, onclick: () => aoMudar(page + 1) }, "Próxima")
  );
}

// Capa do jogo. Sem imagem (ou se ela não carregar), um degradê azul com a inicial.
export function criarCapa(nome, url, classe = "capa") {
  if (!url) {
    return criarCapaReserva(nome, classe);
  }
  const imagem = el("img", { class: classe, src: url, alt: "Capa de " + nome, loading: "lazy" });
  imagem.addEventListener("error", () => imagem.replaceWith(criarCapaReserva(nome, classe)));
  return imagem;
}

function criarCapaReserva(nome, classe) {
  const reserva = el("div", { class: classe + " capa--reserva", role: "img", "aria-label": "Capa de " + nome });
  reserva.textContent = nome.charAt(0).toUpperCase();
  // A cor sai do próprio nome: o mesmo jogo tem sempre o mesmo tom de azul.
  let soma = 0;
  for (let i = 0; i < nome.length; i++) {
    soma += nome.charCodeAt(i);
  }
  const tom = 195 + (soma % 50);
  reserva.style.background = "linear-gradient(135deg, hsl(" + tom + ", 80%, 55%), hsl(" + (tom + 25) + ", 70%, 25%))";
  return reserva;
}

// Etiqueta de status (Disponível, Ativo, Em atraso...).
export function etiqueta(texto, modificador) {
  return el("span", { class: "status status--" + modificador }, texto);
}
