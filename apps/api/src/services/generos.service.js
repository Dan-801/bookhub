// Gêneros: só consulta por enquanto. Criar, renomear e excluir dependem de um
// "admin da plataforma", que ainda não existe (docs/api/rotas.md, Pendências).

import { naoEncontrado } from "../errors/app-error.js";
import { formatarGenero } from "../models/genero.model.js";

export function criarGenerosService({ repositorios }) {
  const { generos } = repositorios;

  return {
    // GET /genres. Sem paginação: são poucos (os 19 do RAWG e algum novo).
    async listar() {
      return { data: (await generos.listar()).map(formatarGenero) };
    },

    // GET /genres/:id
    async ver(id) {
      const genero = await generos.buscar(id);
      if (!genero) {
        throw naoEncontrado("Gênero não encontrado.");
      }
      return formatarGenero(genero);
    },
  };
}
