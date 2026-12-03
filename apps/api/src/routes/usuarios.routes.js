import { Router } from "express";
import { criarUsuariosController } from "../controllers/usuarios.controller.js";
import { exigirAdmin } from "../middlewares/autenticacao.js";

export function rotasUsuarios({ usuariosService, exigirLogin }) {
  const controller = criarUsuariosController({ usuariosService });
  const router = Router();

  router.post("/users", controller.cadastrar);
  router.get("/users", exigirLogin, exigirAdmin, controller.listar);
  // /users/me vem antes de /users/:id, senão "me" seria lido como um id.
  router.get("/users/me", exigirLogin, controller.verMinhaConta);
  router.get("/users/:id", exigirLogin, controller.ver);
  router.patch("/users/:id", exigirLogin, controller.alterar);
  router.delete("/users/:id", exigirLogin, controller.desativar);

  return router;
}
