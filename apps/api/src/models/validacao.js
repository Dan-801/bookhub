// Peças de validação usadas por todos os models.
//
// Cada função devolve uma lista de problemas no formato dos "details" do erro
// 400 ({ field, message }). Lista vazia = tudo certo. Assim um único 400 mostra
// todos os campos errados de uma vez, em vez de um por requisição.

import { erroDeValidacao } from "../errors/app-error.js";

// Qualquer versão de UUID: a API gera v4, mas o seed usa o UUID() do MySQL (v1).
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ehUuid(valor) {
  return typeof valor === "string" && FORMATO_UUID.test(valor);
}

// "id com formato inválido no caminho retorna 400" (rotas.md, Regras gerais).
export function exigirUuid(valor, campo = "id") {
  if (!ehUuid(valor)) {
    throw erroDeValidacao([{ field: campo, message: "Precisa ser um UUID." }]);
  }
}

// O body precisa ser um objeto JSON. Sem Content-Type JSON, o Express deixa req.body vazio.
export function exigirObjeto(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw erroDeValidacao([{ field: "body", message: "Envie um objeto JSON (Content-Type: application/json)." }]);
  }
}

// "Campo desconhecido retorna 400. A API não ignora em silêncio o que não vai usar."
export function camposNaoAceitos(objeto, aceitos) {
  return Object.keys(objeto)
    .filter((campo) => !aceitos.includes(campo))
    .map((campo) => ({ field: campo, message: "Campo não aceito." }));
}

// Listas: page (padrão 1) e limit (padrão 20, máximo 100).
export function lerPaginacao(query, problemas) {
  const page = lerInteiro(query.page, 1, "page", 1, Infinity, problemas);
  const limit = lerInteiro(query.limit, 20, "limit", 1, 100, problemas);
  return { page, limit, offset: (page - 1) * limit };
}

function lerInteiro(valor, padrao, campo, minimo, maximo, problemas) {
  if (valor === undefined) {
    return padrao;
  }
  const numero = Number(valor);
  if (typeof valor !== "string" || !/^\d+$/.test(valor) || numero < minimo || numero > maximo) {
    const faixa = maximo === Infinity ? `a partir de ${minimo}` : `entre ${minimo} e ${maximo}`;
    problemas.push({ field: campo, message: `Precisa ser um número inteiro ${faixa}.` });
    return padrao;
  }
  return numero;
}

export function lancarSeHouver(problemas) {
  if (problemas.length > 0) {
    throw erroDeValidacao(problemas);
  }
}
