import { Router } from "express";
import { criarUsuariosController } from "../controllers/usuarios.controller.js";

// A conta é da pessoa: cada um só vê e altera a própria (/users/me). Os dados das
// pessoas de uma empresa ficam em /members, com o admin da empresa (ADR 0009).
export function rotasUsuarios({ usuariosService, exigirLogin }) {
  const controller = criarUsuariosController({ usuariosService });
  const router = Router();

  router.post("/users", controller.cadastrar);
  router.get("/users/me", exigirLogin, controller.verMinhaConta);
  router.patch("/users/me", exigirLogin, controller.alterar);
  router.delete("/users/me", exigirLogin, controller.desativar);

  return router;
}
