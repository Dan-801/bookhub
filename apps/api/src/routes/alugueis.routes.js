import { Router } from "express";
import { criarAlugueisController } from "../controllers/alugueis.controller.js";
import { exigirEmpresa } from "../middlewares/autenticacao.js";

// Aluguéis da empresa ativa. Quem pode ver, pagar ou devolver depende do aluguel
// (quem alugou, o dono do jogo, um admin), então é conferido no service.
export function rotasAlugueis({ alugueisService, exigirLogin }) {
  const controller = criarAlugueisController({ alugueisService });
  const router = Router();
  const daEmpresa = [exigirLogin, exigirEmpresa];

  router.post("/loans", daEmpresa, controller.inscrever);
  router.get("/loans", daEmpresa, controller.listar);
  router.get("/loans/:id", daEmpresa, controller.ver);
  router.post("/loans/:id/payments", daEmpresa, controller.pagar);
  router.get("/loans/:id/payments", daEmpresa, controller.pagamentos);
  router.post("/loans/:id/return", daEmpresa, controller.devolver);

  return router;
}
