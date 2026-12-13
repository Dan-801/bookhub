// POST /auth/login, PUT /auth/company e POST /auth/logout.

import { validarLogin, validarTrocaDeEmpresa } from "../models/usuario.model.js";
import { gravarCookieDeSessao, limparCookieDeSessao } from "../middlewares/autenticacao.js";

export function criarAuthController({ authService }) {
  return {
    async entrar(req, res) {
      const { token, conta } = await authService.entrar(validarLogin(req.body));
      gravarCookieDeSessao(res, token);
      // O token também vai no corpo para o servidor do Next, que o guarda num cookie
      // HttpOnly dele e manda de volta em Authorization: Bearer (ADR 0010).
      res.json({ ...conta, token });
    },

    async trocarEmpresa(req, res) {
      const companyId = validarTrocaDeEmpresa(req.body);
      res.json(await authService.trocarEmpresa(req.usuario, req.sessaoId, companyId));
    },

    async sair(req, res) {
      await authService.sair(req.sessaoId);
      limparCookieDeSessao(res);
      res.status(204).end();
    },
  };
}
