// Autenticação por cookie de sessão (ADR 0004), empresa ativa e checagem de admin (ADR 0009).
//
// Em todas as rotas: sem login válido -> 401; logado, mas sem permissão -> 403.

import { naoAutenticado, semPermissao } from "../errors/app-error.js";
import { DURACAO_SESSAO_MS } from "../services/auth.service.js";

export const NOME_COOKIE = "stayvile_sessao";

// HttpOnly: o JavaScript da página não lê o cookie (dificulta roubo por script).
// Secure: só vai por HTTPS. Os navegadores abrem exceção para http://localhost e 127.0.0.1.
// SameSite=Lax: outro site não consegue disparar um POST com o cookie junto.
export const OPCOES_COOKIE = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };

export function gravarCookieDeSessao(res, token) {
  res.cookie(NOME_COOKIE, token, { ...OPCOES_COOKIE, maxAge: DURACAO_SESSAO_MS });
}

export function limparCookieDeSessao(res) {
  res.clearCookie(NOME_COOKIE, OPCOES_COOKIE);
}

// Coloca em req.usuario ({ id }), req.sessaoId e req.empresa quem está logado.
// req.empresa é a empresa ativa da sessão ({ id, role }), ou null sem empresa escolhida.
export function criarExigirLogin({ authService }) {
  return async function exigirLogin(req, res, next) {
    const sessao = await authService.reconhecer(lerCookie(req.headers.cookie, NOME_COOKIE));
    if (!sessao) {
      throw naoAutenticado();
    }
    req.usuario = sessao.usuario;
    req.sessaoId = sessao.sessaoId;
    req.empresa = sessao.empresa;
    next();
  };
}

// Rotas que trabalham com os dados de uma empresa (membros, jogos, aluguéis...).
// Vem sempre depois do exigirLogin.
export function exigirEmpresa(req, res, next) {
  if (!req.empresa) {
    throw semPermissao("Escolha uma empresa para continuar (PUT /auth/company).", "NO_ACTIVE_COMPANY");
  }
  next();
}

// Admin da empresa ativa. Vem sempre depois do exigirEmpresa.
export function exigirAdmin(req, res, next) {
  if (req.empresa.role !== "admin") {
    throw semPermissao("Só um admin da empresa pode fazer isto.");
  }
  next();
}

// Lê um cookie do cabeçalho "Cookie: a=1; b=2" sem precisar do pacote cookie-parser.
export function lerCookie(cabecalho, nome) {
  if (!cabecalho) {
    return null;
  }
  for (const parte of cabecalho.split(";")) {
    const separador = parte.indexOf("=");
    if (separador !== -1 && parte.slice(0, separador).trim() === nome) {
      return parte.slice(separador + 1).trim();
    }
  }
  return null;
}
