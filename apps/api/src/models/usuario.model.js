// Usuário (a conta da pessoa): validação do que chega nas rotas e formato do que sai.
// Regras de docs/api/rotas.md, seções "Usuários" e "Login e empresa ativa".
//
// A conta não tem papel: o papel é por empresa, em company_users (ADR 0009).

import { exigirObjeto, camposNaoAceitos, lerIdDoBody, lancarSeHouver } from "./validacao.js";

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
// company_id é opcional: sem ele, quem tem uma empresa só entra direto nela.
export function validarLogin(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["email", "password", "company_id"]);

  if (typeof body.email !== "string" || body.email.trim() === "") {
    problemas.push({ field: "email", message: "Obrigatório." });
  }
  if (typeof body.password !== "string" || body.password === "") {
    problemas.push({ field: "password", message: "Obrigatório." });
  }
  let companyId;
  if ("company_id" in body) {
    companyId = lerIdDoBody(body.company_id, "company_id", problemas);
  }

  lancarSeHouver(problemas);
  return { email: body.email.trim().toLowerCase(), password: body.password, companyId };
}

// PUT /auth/company
export function validarTrocaDeEmpresa(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["company_id"]);
  const companyId = lerIdDoBody(body.company_id, "company_id", problemas);
  lancarSeHouver(problemas);
  return companyId;
}

// PATCH /users/me. Devolve só os campos enviados.
// A regra de current_password (obrigatória para trocar a senha) fica no service.
export function validarAlteracao(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["name", "email", "password", "current_password"]).map((p) =>
    p.field === "role"
      ? { field: "role", message: "O papel é por empresa: quem muda é um admin, em PATCH /members/:user_id." }
      : p
  );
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

  const mudancas = ["name", "email", "password"].filter((campo) => campo in body);
  if (mudancas.length === 0 && problemas.length === 0) {
    problemas.push({ field: "body", message: "Envie pelo menos um campo: name, email ou password." });
  }

  lancarSeHouver(problemas);
  return alteracao;
}

// A conta, como sai no POST /users. password_hash nunca aparece.
export function formatarUsuario(linha) {
  return {
    id: linha.id,
    name: linha.name,
    email: linha.email,
    created_at: linha.created_at,
  };
}

// A conta com a empresa ativa da sessão: login, GET /users/me, PATCH /users/me e
// PUT /auth/company. vinculo vem de empresas.buscarVinculo, ou null sem empresa ativa.
export function formatarConta(usuario, vinculo) {
  return {
    ...formatarUsuario(usuario),
    active_company: vinculo
      ? {
          id: vinculo.id,
          name: vinculo.name,
          role: vinculo.role,
          is_suspended: Boolean(vinculo.is_suspended),
        }
      : null,
  };
}

// Também usados por membro.model.js.
export { lerEmail };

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
