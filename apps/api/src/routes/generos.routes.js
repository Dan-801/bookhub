import { Router } from "express";
import { criarGenerosController } from "../controllers/generos.controller.js";

// Públicas: o catálogo de gêneros é de todas as empresas e não revela nada de nenhuma.
export function rotasGeneros({ generosService }) {
  const controller = criarGenerosController({ generosService });
  const router = Router();

  router.get("/genres", controller.listar);
  router.get("/genres/:id", controller.ver);

  return router;
}
