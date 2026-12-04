import { Router } from "express";
import { criarEmpresasController } from "../controllers/empresas.controller.js";

// Não dependem da empresa ativa: a empresa vem do id no caminho, e o service
// confere o vínculo (404 para quem não participa, 403 para quem não é admin).
export function rotasEmpresas({ empresasService, exigirLogin }) {
  const controller = criarEmpresasController({ empresasService });
  const router = Router();

  router.post("/companies", exigirLogin, controller.criar);
  router.get("/companies", exigirLogin, controller.listarMinhas);
  router.get("/companies/:id", exigirLogin, controller.ver);
  router.patch("/companies/:id", exigirLogin, controller.alterar);
  router.delete("/companies/:id", exigirLogin, controller.desativar);

  return router;
}
