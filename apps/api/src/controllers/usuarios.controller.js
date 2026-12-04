// Rotas de /users. Valida a entrada com o model, chama o service e responde.

import { validarCadastro, validarAlteracao } from "../models/usuario.model.js";
import { limparCookieDeSessao } from "../middlewares/autenticacao.js";

export function criarUsuariosController({ usuariosService }) {
  return {
    async cadastrar(req, res) {
      res.status(201).json(await usuariosService.cadastrar(validarCadastro(req.body)));
    },

    async verMinhaConta(req, res) {
      res.json(await usuariosService.verMinhaConta(req.usuario, req.empresa));
    },

    async alterar(req, res) {
      const alteracao = validarAlteracao(req.body);
      res.json(await usuariosService.alterar(req.usuario, req.sessaoId, req.empresa, alteracao));
    },

    async desativar(req, res) {
      await usuariosService.desativar(req.usuario);
      // A sessão foi apagada junto com a conta: o cookie também sai.
      limparCookieDeSessao(res);
      res.status(204).end();
    },
  };
}
