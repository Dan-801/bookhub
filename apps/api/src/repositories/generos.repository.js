// Consultas da tabela genres: o catálogo do RAWG, igual para todas as empresas.

import { marcadores } from "./sql.js";

export function criarGenerosRepository(db) {
  return {
    async listar() {
      const [linhas] = await db.query("SELECT id, rawg_id, name FROM genres ORDER BY name, id");
      return linhas;
    },

    async buscar(id) {
      const [linhas] = await db.query("SELECT id, rawg_id, name FROM genres WHERE id = ?", [id]);
      return linhas[0] ?? null;
    },

    // Dos ids pedidos, quais existem.
    async idsExistentes(ids) {
      if (ids.length === 0) {
        return [];
      }
      const [linhas] = await db.query(`SELECT id FROM genres WHERE id IN (${marcadores(ids.length)})`, ids);
      return linhas.map((l) => l.id);
    },

    // Gêneros que vieram do RAWG ao anunciar: devolve os ids, criando os que ainda
    // não existem com o nome em inglês do RAWG. Os que já existem mantêm o nome
    // em português (o UPDATE do ON DUPLICATE não mexe em nada).
    async garantirPorRawg(generos) {
      if (generos.length === 0) {
        return [];
      }
      // Sempre na mesma ordem (rawg_id crescente): duas transações travam as linhas
      // na mesma sequência, o que diminui os deadlocks.
      generos = [...generos].sort((a, b) => a.rawg_id - b.rawg_id);
      await db.query(
        `INSERT INTO genres (rawg_id, name) VALUES ${generos.map(() => "(?, ?)").join(", ")} AS novo
         ON DUPLICATE KEY UPDATE rawg_id = novo.rawg_id`,
        generos.flatMap((g) => [g.rawg_id, g.name])
      );
      const rawgIds = generos.map((g) => g.rawg_id);
      const [linhas] = await db.query(`SELECT id FROM genres WHERE rawg_id IN (${marcadores(rawgIds.length)})`, rawgIds);
      return linhas.map((l) => l.id);
    },
  };
}
