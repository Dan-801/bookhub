// Rotas de /purchases. Valida a entrada com o model, chama o service e responde.

import { validarCompra, validarFiltrosCompras } from "../models/compra.model.js";
import { exigirId } from "../models/validacao.js";

export function criarComprasController({ comprasService }) {
  return {
    async comprar(req, res) {
      res.status(201).json(await comprasService.comprar(req.usuario, req.empresa, validarCompra(req.body)));
    },

    async listar(req, res) {
      res.json(await comprasService.listar(req.usuario, req.empresa, validarFiltrosCompras(req.query)));
    },

    async ver(req, res) {
      res.json(await comprasService.ver(req.usuario, req.empresa, exigirId(req.params.id)));
    },
  };
}
