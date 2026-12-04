// Empresa (tenant, ADR 0009): validação do que chega nas rotas e formato do que sai.
// Regras de docs/api/rotas.md, seção "Empresas".

import { exigirObjeto, camposNaoAceitos, lancarSeHouver } from "./validacao.js";

const NOME_MAX = 100; // companies.name VARCHAR(100)

// POST /companies e PATCH /companies/:id: o único campo é o nome.
export function validarEmpresa(body) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["name"]);

  let name;
  if (typeof body.name !== "string" || body.name.trim() === "") {
    problemas.push({ field: "name", message: "Obrigatório, e não pode ser só espaços." });
  } else {
    name = body.name.trim();
    if (name.length > NOME_MAX) {
      problemas.push({ field: "name", message: `No máximo ${NOME_MAX} caracteres.` });
    }
  }

  lancarSeHouver(problemas);
  return { name };
}

// linha vem de empresas.buscarVinculo ou listarDoUsuario: a empresa e o papel de
// quem está logado nela.
export function formatarEmpresa(linha) {
  return {
    id: linha.id,
    name: linha.name,
    role: linha.role,
    created_at: linha.created_at,
  };
}
