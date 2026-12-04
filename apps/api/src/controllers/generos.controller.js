// Rotas de /genres (só consulta).

import { exigirId } from "../models/validacao.js";

export function criarGenerosController({ generosService }) {
  return {
    async listar(req, res) {
      res.json(await generosService.listar());
    },

    async ver(req, res) {
      res.json(await generosService.ver(exigirId(req.params.id)));
    },
  };
}
