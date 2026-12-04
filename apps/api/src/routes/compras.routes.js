import { Router } from "express";
import { criarComprasController } from "../controllers/compras.controller.js";
import { exigirEmpresa } from "../middlewares/autenticacao.js";

// Compras da empresa ativa.
export function rotasCompras({ comprasService, exigirLogin }) {
  const controller = criarComprasController({ comprasService });
  const router = Router();
  const daEmpresa = [exigirLogin, exigirEmpresa];

  router.post("/purchases", daEmpresa, controller.comprar);
  router.get("/purchases", daEmpresa, controller.listar);
  router.get("/purchases/:id", daEmpresa, controller.ver);

  return router;
}
