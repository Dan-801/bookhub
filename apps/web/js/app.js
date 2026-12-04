// ==========================================================
// STAYVILE — página principal
//
// A página fala com a API (servida no mesmo endereço) e passa por três telas:
//   1. entrada: sem login, entrar ou criar conta;
//   2. empresa: logado, mas sem empresa ativa (escolher ou criar uma);
//   3. app: logado com empresa ativa, com as visões Vitrine, Aluguéis, Compras
//      e, para admin, Membros. A visão aberta fica no endereço (#alugueis...).
//
// Cada visão mora no seu módulo. Este arquivo guarda quem está logado, troca as
// telas e trata os erros que valem para todas (sessão vencida, sem empresa).
// ==========================================================

import { criarApi } from "./api.js";
import { mensagemDoErro, PAPEL } from "./regras.js";
import { el, porId, executando } from "./dom.js";
import { criarEntrada } from "./entrada.js";
import { criarVitrine } from "./vitrine.js";
import { criarAnuncio } from "./anunciar.js";
import { criarAlugueis } from "./alugueis.js";
import { criarCompras } from "./compras.js";
import { criarMembros } from "./membros.js";

const api = criarApi();

// Quem está logado (GET /users/me), as empresas dele e os gêneros (para o filtro).
const estado = { conta: null, empresas: [], generos: [] };

const telas = {
  carregando: porId("tela-carregando"),
  entrada: porId("tela-entrada"),
  empresa: porId("tela-empresa"),
  app: porId("tela-app"),
};
const navegacao = porId("navegacao");
const sessao = porId("sessao");
const seletorEmpresa = porId("empresa-ativa");
const avisoSuspensao = porId("aviso-suspensao");
const aviso = porId("aviso");

// ---------- Recursos que todas as visões usam ----------

let prazoAviso = null;
function avisar(texto, tipo = "sucesso") {
  clearTimeout(prazoAviso);
  aviso.textContent = texto;
  aviso.className = "aviso-flutuante aviso-flutuante--" + tipo;
  aviso.hidden = false;
  prazoAviso = setTimeout(() => {
    aviso.hidden = true;
  }, tipo === "erro" ? 8000 : 5000);
}

// Sessão vencida (3h) ou empresa ativa perdida valem para qualquer chamada.
// O resto vira mensagem: no elemento indicado ou no aviso flutuante.
function tratarErro(erro, destino) {
  if (erro && erro.status === 401 && erro.code === "UNAUTHORIZED") {
    estado.conta = null;
    mostrarTela("entrada");
    entrada.mostrarLogin("Sua sessão terminou. Entre de novo.");
    return;
  }
  if (erro && erro.code === "NO_ACTIVE_COMPANY") {
    abrirEscolhaDeEmpresa();
    return;
  }
  if (!erro || erro.name !== "ErroApi") {
    console.error(erro);
  }
  const texto = mensagemDoErro(erro);
  if (destino) {
    destino.textContent = texto;
  } else {
    avisar(texto, "erro");
  }
}

const ctx = {
  api,
  estado,
  avisar,
  tratarErro,
  usuarioId: () => estado.conta.id,
  papel: () => estado.conta.active_company.role,
  suspenso: () => estado.conta.active_company.is_suspended,
  // Depois de pagar, devolver ou mudar papel: a suspensão e o papel podem ter mudado.
  async recarregarConta() {
    estado.conta = await api.minhaConta();
    if (!estado.conta.active_company) {
      abrirEscolhaDeEmpresa();
      return;
    }
    atualizarTopo();
  },
};

// ---------- Telas ----------

function mostrarTela(nome) {
  for (const [chave, tela] of Object.entries(telas)) {
    tela.hidden = chave !== nome;
  }
  navegacao.hidden = nome !== "app";
  sessao.hidden = nome !== "app";
  if (nome !== "app") {
    avisoSuspensao.hidden = true;
  }
}

async function seguirComConta(conta) {
  estado.conta = conta;
  if (!conta.active_company) {
    await abrirEscolhaDeEmpresa();
    return;
  }
  await abrirApp();
}

async function abrirEscolhaDeEmpresa({ podeVoltar = false } = {}) {
  mostrarTela("empresa");
  await entrada.mostrarEmpresas({ podeVoltar });
}

async function abrirApp() {
  try {
    const [empresas, generos] = await Promise.all([
      api.minhasEmpresas(),
      estado.generos.length > 0 ? { data: estado.generos } : api.generos(),
    ]);
    estado.empresas = empresas.data;
    estado.generos = generos.data;
  } catch (erro) {
    tratarErro(erro);
    return;
  }
  for (const visao of Object.values(visoes)) {
    visao.reiniciar();
  }
  atualizarTopo();
  mostrarTela("app");
  irPara(location.hash.slice(1));
}

function atualizarTopo() {
  const empresa = estado.conta.active_company;
  porId("usuario").textContent = estado.conta.name + " · " + PAPEL[empresa.role];

  seletorEmpresa.replaceChildren(
    ...estado.empresas.map((e) => el("option", { value: e.id, selected: e.id === empresa.id }, e.name)),
    el("option", { value: "gerenciar" }, "Criar ou escolher outra…")
  );

  navegacao.querySelector('[data-visao="membros"]').hidden = empresa.role !== "admin";

  avisoSuspensao.hidden = !empresa.is_suspended;
  avisoSuspensao.textContent = empresa.is_suspended
    ? "Sua conta está suspensa em " +
      empresa.name +
      ": há aluguel com pagamento em atraso. Pague o mês ou devolva o jogo para voltar a alugar e comprar."
    : "";
}

// ---------- Visões do app ----------

const vitrine = criarVitrine(ctx);
const visoes = {
  vitrine,
  alugueis: criarAlugueis(ctx),
  compras: criarCompras(ctx),
  membros: criarMembros(ctx),
};
const anuncio = criarAnuncio(ctx, { aoAnunciar: () => vitrine.carregar() });
const secoes = {
  vitrine: porId("visao-vitrine"),
  alugueis: porId("visao-alugueis"),
  compras: porId("visao-compras"),
  membros: porId("visao-membros"),
};

function irPara(nome) {
  if (!secoes[nome] || (nome === "membros" && ctx.papel() !== "admin")) {
    nome = "vitrine";
  }
  for (const [chave, secao] of Object.entries(secoes)) {
    secao.hidden = chave !== nome;
  }
  for (const link of navegacao.querySelectorAll("a")) {
    if (link.dataset.visao === nome) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
  visoes[nome].abrir();
}

window.addEventListener("hashchange", () => {
  if (!telas.app.hidden) {
    irPara(location.hash.slice(1));
  }
});

seletorEmpresa.addEventListener("change", async () => {
  const valor = seletorEmpresa.value;
  if (valor === "gerenciar") {
    seletorEmpresa.value = String(estado.conta.active_company.id);
    await abrirEscolhaDeEmpresa({ podeVoltar: true });
    return;
  }
  seletorEmpresa.disabled = true;
  try {
    const conta = await api.trocarEmpresa(Number(valor));
    anuncio.reiniciar();
    await seguirComConta(conta);
  } catch (erro) {
    seletorEmpresa.value = String(estado.conta.active_company.id);
    tratarErro(erro);
  } finally {
    seletorEmpresa.disabled = false;
  }
});

async function sair(botao) {
  await executando(botao, async () => {
    try {
      await api.sair();
    } catch (erro) {
      // Sessão que já tinha vencido: para a página, dá no mesmo.
      if (erro.status !== 401) {
        tratarErro(erro);
        return;
      }
    }
    estado.conta = null;
    anuncio.reiniciar();
    mostrarTela("entrada");
    entrada.mostrarLogin();
  });
}

porId("botao-sair").addEventListener("click", (evento) => sair(evento.currentTarget));

const entrada = criarEntrada(ctx, {
  aoEntrar: seguirComConta,
  aoVoltar: () => mostrarTela("app"),
  aoSair: sair,
});

// ---------- Início: já há login? ----------

async function iniciar() {
  try {
    await seguirComConta(await api.minhaConta());
  } catch (erro) {
    mostrarTela("entrada");
    if (erro.status === 401) {
      entrada.mostrarLogin();
      return;
    }
    entrada.mostrarLogin(mensagemDoErro(erro));
  }
}

iniciar();
