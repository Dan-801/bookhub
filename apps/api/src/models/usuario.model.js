// Usuário: validação do que chega nas rotas e formato do que sai.
// Regras de docs/api/rotas.md, seção "Usuários".

import {
  exigirObjeto,
  camposNaoAceitos,
  lerPaginacao,
  lancarSeHouver,
} from "./validacao.js";

export const PAPEIS = ["member", "admin"];

const NOME_MAX = 100; // users.name VARCHAR(100)
const EMAIL_MAX = 150; // users.email VARCHAR(150)
const SENHA_MIN = 8;
const FORMATO_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /users
export function validarCadastro(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["name", "email", "password"]).map((p) =>
    p.field === "role" ? { field: "role", message: "Ninguém escolhe o próprio papel no cadastro." } : p
  );

  const name = lerNome(body.name, problemas);
  const email = lerEmail(body.email, problemas);
  const password = lerSenha(body.password, "password", problemas);

  lancarSeHouver(problemas);
  return { name, email, password };
}

// POST /auth/login. Só confere que veio: formato errado é só "e-mail ou senha errados".
export function validarLogin(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["email", "password"]);

  if (typeof body.email !== "string" || body.email.trim() === "") {
    problemas.push({ field: "email", message: "Obrigatório." });
  }
  if (typeof body.password !== "string" || body.password === "") {
    problemas.push({ field: "password", message: "Obrigatório." });
  }

  lancarSeHouver(problemas);
  return { email: body.email.trim().toLowerCase(), password: body.password };
}

// PATCH /users/:id. Devolve só os campos enviados.
// As regras que dependem de quem está logado (role só para admin, current_password
// para trocar a própria senha) ficam no service.
export function validarAlteracao(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["name", "email", "password", "current_password", "role"]);
  const alteracao = {};

  if ("name" in body) {
    alteracao.name = lerNome(body.name, problemas);
  }
  if ("email" in body) {
    alteracao.email = lerEmail(body.email, problemas);
  }
  if ("password" in body) {
    alteracao.password = lerSenha(body.password, "password", problemas);
  }
  if ("current_password" in body) {
    if (typeof body.current_password !== "string" || body.current_password === "") {
      problemas.push({ field: "current_password", message: "Precisa ser um texto." });
    } else if (!("password" in body)) {
      problemas.push({ field: "current_password", message: "Só é usado junto com a nova senha (password)." });
    }
    alteracao.current_password = body.current_password;
  }
  if ("role" in body) {
    if (!PAPEIS.includes(body.role)) {
      problemas.push({ field: "role", message: "Precisa ser member ou admin." });
    }
    alteracao.role = body.role;
  }

  const mudancas = ["name", "email", "password", "role"].filter((campo) => campo in body);
  if (mudancas.length === 0 && problemas.length === 0) {
    problemas.push({ field: "body", message: "Envie pelo menos um campo: name, email, password ou role." });
  }

  lancarSeHouver(problemas);
  return alteracao;
}

// GET /users
export function validarFiltrosLista(query) {
  const problemas = camposNaoAceitos(query, ["search", "role", "page", "limit"]);

  let search = null;
  if (query.search !== undefined) {
    if (typeof query.search !== "string") {
      problemas.push({ field: "search", message: "Envie um único texto." });
    } else if (query.search.trim() !== "") {
      search = query.search.trim();
    }
  }

  let role = null;
  if (query.role !== undefined) {
    if (!PAPEIS.includes(query.role)) {
      problemas.push({ field: "role", message: "Precisa ser member ou admin." });
    } else {
      role = query.role;
    }
  }

  const paginacao = lerPaginacao(query, problemas);
  lancarSeHouver(problemas);
  return { search, role, ...paginacao };
}

// O que sai nas respostas. password_hash nunca aparece.
export function formatarUsuario(linha) {
  return {
    id: linha.id,
    name: linha.name,
    email: linha.email,
    role: linha.role,
    is_suspended: Boolean(linha.is_suspended),
    created_at: linha.created_at,
  };
}

function lerNome(valor, problemas) {
  if (typeof valor !== "string" || valor.trim() === "") {
    problemas.push({ field: "name", message: "Obrigatório, e não pode ser só espaços." });
    return undefined;
  }
  const nome = valor.trim();
  if (nome.length > NOME_MAX) {
    problemas.push({ field: "name", message: `No máximo ${NOME_MAX} caracteres.` });
  }
  return nome;
}

function lerEmail(valor, problemas) {
  if (typeof valor !== "string" || valor.trim() === "") {
    problemas.push({ field: "email", message: "Obrigatório." });
    return undefined;
  }
  const email = valor.trim().toLowerCase();
  if (!FORMATO_EMAIL.test(email)) {
    problemas.push({ field: "email", message: "Formato de e-mail inválido." });
  } else if (email.length > EMAIL_MAX) {
    problemas.push({ field: "email", message: `No máximo ${EMAIL_MAX} caracteres.` });
  }
  return email;
}

function lerSenha(valor, campo, problemas) {
  if (typeof valor !== "string") {
    problemas.push({ field: campo, message: "Obrigatório." });
    return undefined;
  }
  if (valor.length < SENHA_MIN) {
    problemas.push({ field: campo, message: `No mínimo ${SENHA_MIN} caracteres.` });
  }
  return valor;
}
