import { Router } from "express";
import { criarJogosController } from "../controllers/jogos.controller.js";
import { exigirEmpresa } from "../middlewares/autenticacao.js";

// Jogos da empresa ativa. Todas as rotas exigem login e empresa ativa; quem pode
// alterar (o dono ou um admin) é conferido no service, porque depende do jogo.
export function rotasJogos({ jogosService, exigirLogin }) {
  const controller = criarJogosController({ jogosService });
  const router = Router();
  const daEmpresa = [exigirLogin, exigirEmpresa];

  router.get("/rawg/games", daEmpresa, controller.buscarNoRawg);
  router.get("/games", daEmpresa, controller.listar);
  router.post("/games", daEmpresa, controller.anunciar);
  router.get("/games/:id", daEmpresa, controller.ver);
  router.patch("/games/:id", daEmpresa, controller.alterarPrecos);
  router.put("/games/:id/genres", daEmpresa, controller.definirGeneros);
  router.delete("/games/:id", daEmpresa, controller.retirar);

  return router;
}
