// Rotas de /games e /rawg/games. Valida a entrada com o model, chama o service e responde.

import {
  validarBuscaRawg,
  validarFiltrosLista,
  validarAnuncio,
  validarAlteracaoAnuncio,
  validarRanking,
  validarGeneros,
} from "../models/jogo.model.js";
import { exigirId } from "../models/validacao.js";

export function criarJogosController({ jogosService }) {
  return {
    async buscarNoRawg(req, res) {
      res.json(await jogosService.buscarNoRawg(req.usuario, req.empresa, validarBuscaRawg(req.query)));
    },

    async listar(req, res) {
      res.json(await jogosService.listar(req.empresa, validarFiltrosLista(req.query)));
    },

    async ver(req, res) {
      res.json(await jogosService.ver(req.empresa, exigirId(req.params.id)));
    },

    async anunciar(req, res) {
      res.status(201).json(await jogosService.anunciar(req.usuario, req.empresa, validarAnuncio(req.body)));
    },

    async alterarAnuncio(req, res) {
      const id = exigirId(req.params.id);
      const alteracao = validarAlteracaoAnuncio(req.body);
      res.json(await jogosService.alterarAnuncio(req.usuario, req.empresa, id, alteracao));
    },

    async ranking(req, res) {
      validarRanking(req.query);
      res.json(await jogosService.ranking(req.empresa));
    },

    async definirGeneros(req, res) {
      const id = exigirId(req.params.id);
      const genreIds = validarGeneros(req.body);
      res.json(await jogosService.definirGeneros(req.usuario, req.empresa, id, genreIds));
    },

    async retirar(req, res) {
      await jogosService.retirar(req.usuario, req.empresa, exigirId(req.params.id));
      res.status(204).end();
    },
  };
}
