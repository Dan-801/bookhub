// Rotas de /companies. Valida a entrada com o model, chama o service e responde.

import { validarEmpresa } from "../models/empresa.model.js";
import { exigirId } from "../models/validacao.js";

export function criarEmpresasController({ empresasService }) {
  return {
    async criar(req, res) {
      res.status(201).json(await empresasService.criar(req.usuario, validarEmpresa(req.body)));
    },

    async listarMinhas(req, res) {
      res.json(await empresasService.listarMinhas(req.usuario));
    },

    async ver(req, res) {
      res.json(await empresasService.ver(req.usuario, exigirId(req.params.id)));
    },

    async alterar(req, res) {
      const id = exigirId(req.params.id);
      res.json(await empresasService.alterar(req.usuario, id, validarEmpresa(req.body)));
    },

    async desativar(req, res) {
      await empresasService.desativar(req.usuario, exigirId(req.params.id));
      res.status(204).end();
    },
  };
}
