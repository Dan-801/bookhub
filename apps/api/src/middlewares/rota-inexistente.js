// Fica depois de todas as rotas: se a requisição chegou aqui, ninguém atendeu.

import { naoEncontrado } from "../errors/app-error.js";

export function rotaInexistente(req, res, next) {
  next(naoEncontrado("Rota não encontrada."));
}
