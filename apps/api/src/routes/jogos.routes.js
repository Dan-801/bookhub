import { Router } from "express";
import { criarJogosController } from "../controllers/jogos.controller.js";
import { exigirEmpresa, exigirAdmin } from "../middlewares/autenticacao.js";

// Jogos da empresa ativa. Todas as rotas exigem login e empresa ativa; quem pode
// alterar (o dono ou um admin) é conferido no service, porque depende do jogo.
// Anunciar (e buscar no RAWG para anunciar) é só para admin da empresa ativa.
export function rotasJogos({ jogosService, exigirLogin }) {
  const controller = criarJogosController({ jogosService });
  const router = Router();
  const daEmpresa = [exigirLogin, exigirEmpresa];

  router.get("/rawg/games", daEmpresa, exigirAdmin, controller.buscarNoRawg);
  router.get("/games", daEmpresa, controller.listar);
  // Antes de /games/:id, senão "ranking" seria lido como um id.
  router.get("/games/ranking", daEmpresa, controller.ranking);
  router.post("/games", daEmpresa, exigirAdmin, controller.anunciar);
  router.get("/games/:id", daEmpresa, controller.ver);
  router.patch("/games/:id", daEmpresa, controller.alterarAnuncio);
  router.put("/games/:id/genres", daEmpresa, controller.definirGeneros);
  router.delete("/games/:id", daEmpresa, controller.retirar);

  return router;
}
