// Rotas de /users. Valida a entrada com o model, chama o service e responde.

import { validarCadastro, validarAlteracao, validarFiltrosLista } from "../models/usuario.model.js";
import { exigirUuid } from "../models/validacao.js";
import { limparCookieDeSessao } from "../middlewares/autenticacao.js";

export function criarUsuariosController({ usuariosService }) {
  return {
    async cadastrar(req, res) {
      res.status(201).json(await usuariosService.cadastrar(validarCadastro(req.body)));
    },

    async verMinhaConta(req, res) {
      res.json(await usuariosService.verMinhaConta(req.usuario));
    },

    async listar(req, res) {
      res.json(await usuariosService.listar(validarFiltrosLista(req.query)));
    },

    async ver(req, res) {
      exigirUuid(req.params.id);
      res.json(await usuariosService.ver(req.usuario, req.params.id));
    },

    async alterar(req, res) {
      exigirUuid(req.params.id);
      const alteracao = validarAlteracao(req.body);
      res.json(await usuariosService.alterar(req.usuario, req.sessaoId, req.params.id, alteracao));
    },

    async desativar(req, res) {
      exigirUuid(req.params.id);
      await usuariosService.desativar(req.usuario, req.params.id);
      // Quem desativou a própria conta perde a sessão: o cookie também sai.
      if (req.params.id === req.usuario.id) {
        limparCookieDeSessao(res);
      }
      res.status(204).end();
    },
  };
}
