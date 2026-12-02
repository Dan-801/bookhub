import { Router } from "express";
import { criarHealthController } from "../controllers/health.controller.js";

export function rotasHealth({ db }) {
  const controller = criarHealthController({ db });
  const router = Router();

  router.get("/health", controller.verificar);

  return router;
}
