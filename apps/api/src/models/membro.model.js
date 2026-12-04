// Membro: o vínculo entre uma pessoa e a empresa ativa (company_users, ADR 0009).
// Regras de docs/api/rotas.md, seção "Membros da empresa".

import { exigirObjeto, camposNaoAceitos, lerPaginacao, lancarSeHouver } from "./validacao.js";
import { lerEmail } from "./usuario.model.js";

export const PAPEIS = ["member", "admin"];

// GET /members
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

// POST /members: { email, role? }. A pessoa precisa já ter conta (POST /users).
export function validarNovoMembro(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["email", "role"]);
  const email = lerEmail(body.email, problemas);
  let role = "member";
  if ("role" in body) {
    role = lerPapel(body.role, problemas);
  }
  lancarSeHouver(problemas);
  return { email, role };
}

// PATCH /members/:user_id: { role }
export function validarPapel(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["role"]);
  const role = lerPapel(body.role, problemas);
  lancarSeHouver(problemas);
  return { role };
}

// O que sai nas respostas. is_suspended é calculado só com os aluguéis desta empresa.
export function formatarMembro(linha) {
  return {
    user_id: linha.user_id,
    name: linha.name,
    email: linha.email,
    role: linha.role,
    is_suspended: Boolean(linha.is_suspended),
    joined_at: linha.joined_at,
  };
}

function lerPapel(valor, problemas) {
  if (!PAPEIS.includes(valor)) {
    problemas.push({ field: "role", message: "Precisa ser member ou admin." });
    return undefined;
  }
  return valor;
}
