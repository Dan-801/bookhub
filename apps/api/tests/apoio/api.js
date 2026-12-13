// Sobe a API com repositórios em memória (sem MySQL) e oferece atalhos para os
// testes de rotas: fazer requisições, criar contas, entrar, criar empresas.

import assert from "node:assert/strict";
import { criarApp } from "../../src/app.js";
import { criarSenhaService } from "../../src/services/senha.service.js";
import { criarRepositoriosEmMemoria } from "./repositorios-memoria.js";
import { criarRawgFalso } from "./rawg-falso.js";

export const SENHA = "senha-forte-123";

// Custo baixo só para os testes rodarem rápido. O custo de produção é testado em senha.test.js.
const senha = criarSenhaService({ custo: { N: 2 ** 10, r: 8, p: 1 } });

export async function iniciarApi() {
  const { repositorios, controle } = criarRepositoriosEmMemoria();
  const rawg = criarRawgFalso();
  const servidor = criarApp({ db: null, repositorios, senha, rawg }).listen(0, "127.0.0.1");
  await new Promise((resolve) => servidor.once("listening", resolve));
  const url = `http://127.0.0.1:${servidor.address().port}`;

  // Faz a requisição e devolve { status, corpo, cookie, setCookie }.
  async function chamar(metodo, caminho, { body, cookie, headers: extras = {} } = {}) {
    const headers = { ...extras };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`${url}${caminho}`, {
      method: metodo,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const texto = await res.text();
    const setCookie = res.headers.get("set-cookie");
    return {
      status: res.status,
      corpo: texto ? JSON.parse(texto) : null,
      setCookie,
      cookie: setCookie ? setCookie.split(";")[0] : null, // "stayvile_sessao=<token>"
    };
  }

  // Confere o status esperado e devolve o corpo.
  async function esperar(status, metodo, caminho, opcoes) {
    const res = await chamar(metodo, caminho, opcoes);
    assert.equal(res.status, status, `${metodo} ${caminho}: ${JSON.stringify(res.corpo)}`);
    return res;
  }

  async function cadastrar(name, email, password = SENHA) {
    return (await esperar(201, "POST", "/users", { body: { name, email, password } })).corpo;
  }

  // Entra e devolve o cookie. companyId é opcional, como no login de verdade.
  async function entrar(email, { password = SENHA, companyId } = {}) {
    const body = { email, password };
    if (companyId !== undefined) body.company_id = companyId;
    return (await esperar(200, "POST", "/auth/login", { body })).cookie;
  }

  // Cria a conta e entra (sem empresa ainda). Devolve { usuario, cookie }.
  async function pessoa(name, email) {
    const usuario = await cadastrar(name, email);
    return { usuario, cookie: await entrar(email) };
  }

  // Quem cria vira admin. Já deixa a empresa ativa na sessão de quem criou.
  async function criarEmpresa(cookie, name = "Locadora Pixel") {
    const empresa = (await esperar(201, "POST", "/companies", { cookie, body: { name } })).corpo;
    await esperar(200, "PUT", "/auth/company", { cookie, body: { company_id: empresa.id } });
    return empresa;
  }

  // Um admin adiciona alguém à empresa ativa dele.
  async function adicionar(cookieAdmin, email, role = "member") {
    return (await esperar(201, "POST", "/members", { cookie: cookieAdmin, body: { email, role } })).corpo;
  }

  async function ativar(cookie, companyId) {
    return (await esperar(200, "PUT", "/auth/company", { cookie, body: { company_id: companyId } })).corpo;
  }

  // Cenário comum: Ana é admin da "Locadora Pixel" e Bruno é membro, os dois
  // com a Pixel ativa na sessão.
  async function empresaComAdminEMembro() {
    const ana = await pessoa("Ana", "ana@email.com");
    const empresa = await criarEmpresa(ana.cookie);
    const bruno = await pessoa("Bruno", "bruno@email.com");
    await adicionar(ana.cookie, "bruno@email.com");
    await ativar(bruno.cookie, empresa.id);
    return { empresa, ana, bruno };
  }

  // Anuncia um jogo do RAWG falso na empresa ativa de quem chamou. Devolve a ficha.
  async function anunciar(cookie, rawgId, precos = { rental_price: 9.9, sale_price: 79.9 }) {
    return (await esperar(201, "POST", "/games", { cookie, body: { rawg_id: rawgId, ...precos } })).corpo;
  }

  async function mudarPapel(cookieAdmin, userId, role) {
    return (await esperar(200, "PATCH", `/members/${userId}`, { cookie: cookieAdmin, body: { role } })).corpo;
  }

  // Só admin anuncia. Para ter um dono de jogo que é membro comum (o caso de quem
  // anunciou quando era admin e depois perdeu o papel), o admin promove a pessoa,
  // ela faz o que precisa (tarefa) e volta a ser membro.
  async function comoAdminTemporario(cookieAdmin, pessoaAlvo, tarefa) {
    await mudarPapel(cookieAdmin, pessoaAlvo.usuario.id, "admin");
    try {
      return await tarefa();
    } finally {
      await mudarPapel(cookieAdmin, pessoaAlvo.usuario.id, "member");
    }
  }

  return {
    url,
    controle,
    rawg,
    anunciar,
    mudarPapel,
    comoAdminTemporario,
    chamar,
    esperar,
    cadastrar,
    entrar,
    pessoa,
    criarEmpresa,
    adicionar,
    ativar,
    empresaComAdminEMembro,
    fechar: () => servidor.close(),
  };
}
