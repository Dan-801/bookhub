// Telas de entrada (entrar e criar conta) e de escolha da empresa ativa.

import { el, porId, executando } from "./dom.js";
import { PAPEL } from "./regras.js";

export function criarEntrada(ctx, { aoEntrar, aoVoltar, aoSair }) {
  const blocoEntrar = porId("bloco-entrar");
  const blocoCadastro = porId("bloco-cadastro");
  const formEntrar = porId("form-entrar");
  const formCadastro = porId("form-cadastro");
  const avisoEntrada = porId("entrada-aviso");
  const erroEntrar = porId("entrar-erro");
  const erroCadastro = porId("cadastro-erro");
  const erroEmpresa = porId("empresa-erro");
  const listaEmpresas = porId("lista-empresas");
  const semEmpresas = porId("sem-empresas");
  const formEmpresa = porId("form-empresa");
  const botaoVoltar = porId("empresa-voltar");

  // ---------- Entrar e criar conta ----------

  function mostrarLogin(mensagem = "") {
    blocoCadastro.hidden = true;
    blocoEntrar.hidden = false;
    avisoEntrada.textContent = mensagem;
    avisoEntrada.hidden = mensagem === "";
    erroEntrar.textContent = "";
    porId("entrar-senha").value = "";
    porId("entrar-email").focus();
  }

  porId("ir-cadastro").addEventListener("click", () => {
    blocoEntrar.hidden = true;
    blocoCadastro.hidden = false;
    erroCadastro.textContent = "";
    porId("cadastro-nome").focus();
  });
  porId("ir-entrar").addEventListener("click", () => mostrarLogin());

  formEntrar.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const email = porId("entrar-email").value.trim();
    const password = porId("entrar-senha").value;
    if (email === "" || password === "") {
      erroEntrar.textContent = "Informe o e-mail e a senha.";
      return;
    }
    erroEntrar.textContent = "";
    executando(formEntrar.querySelector("button[type=submit]"), async () => {
      try {
        await aoEntrar(await ctx.api.entrar({ email, password }));
      } catch (erro) {
        ctx.tratarErro(erro, erroEntrar);
      }
    });
  });

  formCadastro.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const name = porId("cadastro-nome").value.trim();
    const email = porId("cadastro-email").value.trim();
    const password = porId("cadastro-senha").value;
    const problema =
      name === ""
        ? "Informe o seu nome."
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
          ? "Informe um e-mail válido."
          : password.length < 8
            ? "A senha precisa ter pelo menos 8 caracteres."
            : "";
    erroCadastro.textContent = problema;
    if (problema) {
      return;
    }
    executando(formCadastro.querySelector("button[type=submit]"), async () => {
      try {
        await ctx.api.cadastrar({ name, email, password });
        formCadastro.reset();
        await aoEntrar(await ctx.api.entrar({ email, password }));
      } catch (erro) {
        ctx.tratarErro(erro, erroCadastro);
      }
    });
  });

  // ---------- Escolher ou criar a empresa ativa ----------

  async function mostrarEmpresas({ podeVoltar = false } = {}) {
    porId("empresa-saudacao").textContent = "Olá, " + ctx.estado.conta.name + ". Em qual empresa você quer trabalhar?";
    botaoVoltar.hidden = !podeVoltar;
    erroEmpresa.textContent = "";
    listaEmpresas.replaceChildren();
    try {
      ctx.estado.empresas = (await ctx.api.minhasEmpresas()).data;
    } catch (erro) {
      ctx.tratarErro(erro, erroEmpresa);
      return;
    }
    semEmpresas.hidden = ctx.estado.empresas.length > 0;
    const ativa = ctx.estado.conta.active_company;
    for (const empresa of ctx.estado.empresas) {
      const botao = el(
        "button",
        { type: "button", class: "empresa", "aria-current": ativa && ativa.id === empresa.id ? "true" : null },
        el("strong", {}, empresa.name),
        el("span", { class: "texto-suave" }, PAPEL[empresa.role])
      );
      botao.addEventListener("click", () => escolher(botao, empresa.id));
      listaEmpresas.append(el("li", {}, botao));
    }
  }

  function escolher(botao, companyId) {
    erroEmpresa.textContent = "";
    return executando(botao, async () => {
      try {
        await aoEntrar(await ctx.api.trocarEmpresa(companyId));
      } catch (erro) {
        ctx.tratarErro(erro, erroEmpresa);
      }
    });
  }

  formEmpresa.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const campo = porId("empresa-nome");
    const name = campo.value.trim();
    if (name === "") {
      erroEmpresa.textContent = "Informe o nome da empresa.";
      campo.focus();
      return;
    }
    erroEmpresa.textContent = "";
    executando(formEmpresa.querySelector("button[type=submit]"), async () => {
      try {
        // Quem cria vira admin. A empresa nova já vira a ativa.
        const empresa = await ctx.api.criarEmpresa(name);
        formEmpresa.reset();
        await aoEntrar(await ctx.api.trocarEmpresa(empresa.id));
      } catch (erro) {
        ctx.tratarErro(erro, erroEmpresa);
      }
    });
  });

  botaoVoltar.addEventListener("click", aoVoltar);
  porId("empresa-sair").addEventListener("click", (evento) => aoSair(evento.currentTarget));

  return { mostrarLogin, mostrarEmpresas };
}
