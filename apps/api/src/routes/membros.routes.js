import { Router } from "express";
import { criarMembrosController } from "../controllers/membros.controller.js";
import { exigirEmpresa, exigirAdmin } from "../middlewares/autenticacao.js";

// Membros da empresa ativa da sessão (company_users, ADR 0009).
export function rotasMembros({ membrosService, exigirLogin }) {
  const controller = criarMembrosController({ membrosService });
  const router = Router();
  const daEmpresa = [exigirLogin, exigirEmpresa];
  const doAdmin = [...daEmpresa, exigirAdmin];

  router.get("/members", doAdmin, controller.listar);
  router.post("/members", doAdmin, controller.adicionar);
  router.get("/members/:user_id", daEmpresa, controller.ver);
  router.patch("/members/:user_id", doAdmin, controller.alterarPapel);
  router.delete("/members/:user_id", daEmpresa, controller.remover);

  return router;
}
