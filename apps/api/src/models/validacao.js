// Peças de validação usadas por todos os models.
//
// Cada função devolve uma lista de problemas no formato dos "details" do erro
// 400 ({ field, message }). Lista vazia = tudo certo. Assim um único 400 mostra
// todos os campos errados de uma vez, em vez de um por requisição.

import { erroDeValidacao } from "../errors/app-error.js";

// Chaves INT UNSIGNED AUTO_INCREMENT (ADR 0008): de 1 até 4294967295.
const ID_MAXIMO = 4294967295;

export function ehId(valor) {
  return Number.isInteger(valor) && valor >= 1 && valor <= ID_MAXIMO;
}

// "id com formato inválido no caminho retorna 400" (rotas.md, Regras gerais).
// No caminho o id chega como texto: "12" vale; "abc", "0", "-1", "1.5" e "012" não.
export function exigirId(valor, campo = "id") {
  const numero = Number(valor);
  if (typeof valor !== "string" || !/^[1-9]\d*$/.test(valor) || !ehId(numero)) {
    throw erroDeValidacao([{ field: campo, message: "Precisa ser um número inteiro maior que 0." }]);
  }
  return numero;
}

// Na query string o id chega como texto, como no caminho. Ausente = null.
export function lerIdDaQuery(valor, campo, problemas) {
  if (valor === undefined) {
    return null;
  }
  const numero = Number(valor);
  if (typeof valor !== "string" || !/^[1-9]\d*$/.test(valor) || !ehId(numero)) {
    problemas.push({ field: campo, message: "Precisa ser um número inteiro maior que 0." });
    return null;
  }
  return numero;
}

// No body JSON o id vem como número: 12 vale; "12", 0 e 1.5 não.
export function lerIdDoBody(valor, campo, problemas) {
  if (!ehId(valor)) {
    problemas.push({ field: campo, message: "Precisa ser um número inteiro maior que 0." });
    return undefined;
  }
  return valor;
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

// Rotas que não recebem body (pagar um mês, devolver).
export function erroCorpoNaoAceito() {
  return erroDeValidacao([{ field: "body", message: "Esta rota não recebe body." }]);
}
