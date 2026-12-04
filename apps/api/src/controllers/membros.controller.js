// Rotas de /members (membros da empresa ativa). Valida a entrada com o model,
// chama o service e responde.

import { validarFiltrosLista, validarNovoMembro, validarPapel } from "../models/membro.model.js";
import { exigirId } from "../models/validacao.js";

export function criarMembrosController({ membrosService }) {
  return {
    async listar(req, res) {
      res.json(await membrosService.listar(req.empresa, validarFiltrosLista(req.query)));
    },

    async ver(req, res) {
      const userId = exigirId(req.params.user_id, "user_id");
      res.json(await membrosService.ver(req.usuario, req.empresa, userId));
    },

    async adicionar(req, res) {
      res.status(201).json(await membrosService.adicionar(req.empresa, validarNovoMembro(req.body)));
    },

    async alterarPapel(req, res) {
      const userId = exigirId(req.params.user_id, "user_id");
      const papel = validarPapel(req.body);
      res.json(await membrosService.alterarPapel(req.usuario, req.empresa, userId, papel));
    },

    async remover(req, res) {
      const userId = exigirId(req.params.user_id, "user_id");
      await membrosService.remover(req.usuario, req.empresa, userId);
      res.status(204).end();
    },
  };
}
