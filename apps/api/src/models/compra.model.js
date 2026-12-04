// Compra (vitalícia): validação do que chega nas rotas e formato do que sai.
// Regras de docs/api/rotas.md, seção "Compras".

import { validarPedidoDeJogo, validarFiltrosLista } from "./aluguel.model.js";

// POST /purchases: { game_id, user_id? }
export function validarCompra(body) {
  return validarPedidoDeJogo(body, ["purchased_at", "sale_price", "loan_id"]);
}

// GET /purchases: user_id, game_id, page, limit (sem status).
export function validarFiltrosCompras(query) {
  return validarFiltrosLista(query, { comStatus: false });
}

export function formatarCompra(linha) {
  return {
    id: linha.id,
    game: { id: linha.game_id, name: linha.game_name },
    user: { id: linha.user_id, name: linha.user_name },
    owner: { id: linha.owner_id, name: linha.owner_name },
    sale_price: Number(linha.sale_price),
    loan_id: linha.loan_id ?? null,
    purchased_at: linha.purchased_at,
  };
}
