// Aluguel (assinatura mensal, ADR 0005) e os meses pagos: validação do que chega
// nas rotas e formato do que sai. Regras de docs/api/rotas.md, seção "Aluguéis".

import {
  exigirObjeto,
  camposNaoAceitos,
  lerPaginacao,
  lerIdDoBody,
  lerIdDaQuery,
  lancarSeHouver,
  erroCorpoNaoAceito,
} from "./validacao.js";

export const STATUS = ["pending_payment", "active", "payment_overdue", "returned"];

// POST /loans e POST /purchases: { game_id, user_id? }. Sem user_id, é para quem está logado.
export function validarPedidoDeJogo(body, proibidos) {
  exigirObjeto(body);
  const problemas = camposNaoAceitos(body, ["game_id", "user_id"]).map((p) =>
    proibidos.includes(p.field) ? { field: p.field, message: "Quem calcula é o backend." } : p
  );
  const gameId = lerIdDoBody(body.game_id, "game_id", problemas);
  let userId = null;
  if ("user_id" in body) {
    userId = lerIdDoBody(body.user_id, "user_id", problemas) ?? null;
  }
  lancarSeHouver(problemas);
  return { gameId, userId };
}

export function validarInscricao(body) {
  return validarPedidoDeJogo(body, ["loaned_at", "returned_at", "rental_price"]);
}

// GET /loans e GET /purchases. status só existe nos aluguéis.
export function validarFiltrosLista(query, { comStatus = true } = {}) {
  const aceitos = ["user_id", "game_id", "page", "limit", ...(comStatus ? ["status"] : [])];
  const problemas = camposNaoAceitos(query, aceitos);
  let status = null;
  if (comStatus && query.status !== undefined) {
    if (!STATUS.includes(query.status)) {
      problemas.push({ field: "status", message: `Precisa ser um destes: ${STATUS.join(", ")}.` });
    } else {
      status = query.status;
    }
  }
  const userId = lerIdDaQuery(query.user_id, "user_id", problemas);
  const gameId = lerIdDaQuery(query.game_id, "game_id", problemas);
  const paginacao = lerPaginacao(query, problemas);
  lancarSeHouver(problemas);
  return { status, userId, gameId, ...paginacao };
}

// Rotas sem entrada (pagar, devolver): o body precisa vir vazio. {} também vale.
export function exigirSemCorpo(body) {
  if (body === undefined) {
    return;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length > 0) {
    throw erroCorpoNaoAceito();
  }
}

export function formatarAluguel(linha) {
  return {
    id: linha.id,
    status: linha.status,
    game: { id: linha.game_id, name: linha.game_name },
    user: { id: linha.user_id, name: linha.user_name },
    owner: { id: linha.owner_id, name: linha.owner_name },
    rental_price: Number(linha.rental_price),
    loaned_at: linha.loaned_at,
    returned_at: linha.returned_at ?? null,
    months_paid: Number(linha.months_paid ?? 0),
    paid_until: linha.paid_until ?? null,
    renewal_deadline: linha.renewal_deadline ?? null,
  };
}

export function formatarPagamento(linha) {
  return {
    id: linha.id,
    period_number: linha.period_number,
    period_start: linha.period_start,
    period_end: linha.period_end,
    amount: Number(linha.amount),
    paid_at: linha.paid_at,
    marked_by: { id: linha.marked_by, name: linha.marked_by_name },
  };
}
