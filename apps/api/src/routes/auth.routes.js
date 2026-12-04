import { Router } from "express";
import { criarAuthController } from "../controllers/auth.controller.js";

export function rotasAuth({ authService, exigirLogin }) {
  const controller = criarAuthController({ authService });
  const router = Router();

  router.post("/auth/login", controller.entrar);
  router.put("/auth/company", exigirLogin, controller.trocarEmpresa);
  router.post("/auth/logout", exigirLogin, controller.sair);

  return router;
}
