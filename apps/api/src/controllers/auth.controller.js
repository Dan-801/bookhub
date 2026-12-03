// POST /auth/login e POST /auth/logout.

import { validarLogin } from "../models/usuario.model.js";
import { gravarCookieDeSessao, limparCookieDeSessao } from "../middlewares/autenticacao.js";

export function criarAuthController({ authService }) {
  return {
    async entrar(req, res) {
      const { token, usuario } = await authService.entrar(validarLogin(req.body));
      gravarCookieDeSessao(res, token);
      res.json(usuario);
    },

    async sair(req, res) {
      await authService.sair(req.sessaoId);
      limparCookieDeSessao(res);
      res.status(204).end();
    },
  };
}
