// Rotas de /loans. Valida a entrada com o model, chama o service e responde.

import { validarInscricao, validarFiltrosLista, exigirSemCorpo } from "../models/aluguel.model.js";
import { exigirId } from "../models/validacao.js";

export function criarAlugueisController({ alugueisService }) {
  return {
    async inscrever(req, res) {
      res.status(201).json(await alugueisService.inscrever(req.usuario, req.empresa, validarInscricao(req.body)));
    },

    async listar(req, res) {
      res.json(await alugueisService.listar(req.usuario, req.empresa, validarFiltrosLista(req.query)));
    },

    async ver(req, res) {
      res.json(await alugueisService.ver(req.usuario, req.empresa, exigirId(req.params.id)));
    },

    async pagar(req, res) {
      const id = exigirId(req.params.id);
      exigirSemCorpo(req.body);
      res.status(201).json(await alugueisService.pagar(req.usuario, req.empresa, id));
    },

    async pagamentos(req, res) {
      res.json(await alugueisService.pagamentos(req.usuario, req.empresa, exigirId(req.params.id)));
    },

    async devolver(req, res) {
      const id = exigirId(req.params.id);
      exigirSemCorpo(req.body);
      res.json(await alugueisService.devolver(req.usuario, req.empresa, id));
    },
  };
}
