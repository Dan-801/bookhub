// Consultas da tabela games e da ligação game_genres.
//
// Toda consulta recebe o companyId (ADR 0009): um jogo de outra empresa nunca
// aparece e nunca é alterado. Anúncio retirado (deleted_at) só conta na trava de
// "já anuncia", porque o UNIQUE (company_id, owner_id, rawg_id) vale para ele também.

import { escaparLike, marcadores } from "./sql.js";

const COLUNAS = `
  g.id, g.rawg_id, g.name, g.released_at, g.cover_url, g.description, g.rental_price, g.sale_price,
  g.created_at, g.owner_id, u.name AS owner_name`;

const FROM_ATIVOS = `
  FROM games AS g
  JOIN users AS u ON u.id = g.owner_id
  WHERE g.company_id = ? AND g.deleted_at IS NULL`;

// Só estas colunas podem ir para o UPDATE. O nome da coluna nunca vem de quem chamou.
const EDITAVEIS = ["rental_price", "sale_price", "description"];

// Top 10: anúncios ativos com mais compras (ou inscrições de aluguel) nos últimos dias.
function rankingSql(tabela, coluna) {
  return `
    SELECT g.id, g.name, g.cover_url, g.rental_price, g.sale_price, g.owner_id, u.name AS owner_name,
           COUNT(*) AS total
    FROM ${tabela} AS t
    JOIN games AS g ON g.company_id = t.company_id AND g.id = t.game_id
    JOIN users AS u ON u.id = g.owner_id
    WHERE t.company_id = ? AND t.${coluna} >= NOW() - INTERVAL ? DAY AND g.deleted_at IS NULL
    GROUP BY g.id, g.name, g.cover_url, g.rental_price, g.sale_price, g.owner_id, u.name
    ORDER BY total DESC, g.name, g.id
    LIMIT ?`;
}

export function criarJogosRepository(db) {
  return {
    async listar({ companyId, search, genreId, ownerId, offer, limit, offset }) {
      const condicoes = [];
      const valores = [companyId];
      if (search) {
        condicoes.push("g.name LIKE ?");
        valores.push(`%${escaparLike(search)}%`);
      }
      if (genreId) {
        condicoes.push("EXISTS (SELECT 1 FROM game_genres AS gg WHERE gg.game_id = g.id AND gg.genre_id = ?)");
        valores.push(genreId);
      }
      if (ownerId) {
        condicoes.push("g.owner_id = ?");
        valores.push(ownerId);
      }
      if (offer === "rental") {
        condicoes.push("g.rental_price IS NOT NULL");
      } else if (offer === "sale") {
        condicoes.push("g.sale_price IS NOT NULL");
      }
      const filtros = condicoes.map((c) => ` AND ${c}`).join("");

      const [linhas] = await db.query(
        `SELECT ${COLUNAS} ${FROM_ATIVOS}${filtros} ORDER BY g.name, g.id LIMIT ? OFFSET ?`,
        [...valores, limit, offset]
      );
      const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${FROM_ATIVOS}${filtros}`, valores);
      return { linhas, total: Number(total) };
    },

    async buscar(companyId, id) {
      const [linhas] = await db.query(`SELECT ${COLUNAS} ${FROM_ATIVOS} AND g.id = ?`, [companyId, id]);
      return linhas[0] ?? null;
    },

    // Gêneros de vários jogos de uma vez: { game_id, id, name }, em ordem de nome.
    async generosDe(gameIds) {
      if (gameIds.length === 0) {
        return [];
      }
      const [linhas] = await db.query(
        `SELECT gg.game_id, ge.id, ge.name
         FROM game_genres AS gg
         JOIN genres AS ge ON ge.id = gg.genre_id
         WHERE gg.game_id IN (${marcadores(gameIds.length)})
         ORDER BY ge.name, ge.id`,
        gameIds
      );
      return linhas;
    },

    // O dono já anuncia (ou anunciou e retirou) esse jogo do RAWG nesta empresa?
    async jaAnuncia(companyId, ownerId, rawgId) {
      const [[linha]] = await db.query(
        "SELECT EXISTS (SELECT 1 FROM games WHERE company_id = ? AND owner_id = ? AND rawg_id = ?) AS sim",
        [companyId, ownerId, rawgId]
      );
      return Boolean(linha.sim);
    },

    // Dos rawgIds, quais o dono já anuncia nesta empresa (inclusive retirados). Devolve um Set.
    async rawgIdsAnunciados(companyId, ownerId, rawgIds) {
      if (rawgIds.length === 0) {
        return new Set();
      }
      const [linhas] = await db.query(
        `SELECT rawg_id FROM games WHERE company_id = ? AND owner_id = ? AND rawg_id IN (${marcadores(rawgIds.length)})`,
        [companyId, ownerId, ...rawgIds]
      );
      return new Set(linhas.map((l) => l.rawg_id));
    },

    // Devolve o id gerado. Lança ER_DUP_ENTRY se o dono já anuncia esse rawg_id na empresa.
    async inserir({ companyId, ownerId, rawgId, name, releasedAt, coverUrl, description = null, rentalPrice, salePrice }) {
      const [resultado] = await db.query(
        `INSERT INTO games (company_id, owner_id, rawg_id, name, released_at, cover_url, description, rental_price, sale_price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [companyId, ownerId, rawgId, name, releasedAt, coverUrl, description, rentalPrice, salePrice]
      );
      return resultado.insertId;
    },

    // Troca a lista inteira de gêneros do jogo. Chamar dentro de transação.
    async definirGeneros(gameId, genreIds) {
      await db.query("DELETE FROM game_genres WHERE game_id = ?", [gameId]);
      if (genreIds.length > 0) {
        await db.query(
          `INSERT INTO game_genres (game_id, genre_id) VALUES ${genreIds.map(() => "(?, ?)").join(", ")}`,
          genreIds.flatMap((genreId) => [gameId, genreId])
        );
      }
    },

    // campos: { rental_price?, sale_price?, description? }, já conferidos pelas regras.
    async atualizar(companyId, id, campos) {
      const nomes = Object.keys(campos).filter((nome) => EDITAVEIS.includes(nome));
      if (nomes.length === 0) {
        return;
      }
      await db.query(
        `UPDATE games SET ${nomes.map((n) => `${n} = ?`).join(", ")} WHERE company_id = ? AND id = ? AND deleted_at IS NULL`,
        [...nomes.map((n) => campos[n]), companyId, id]
      );
    },

    async maisComprados({ companyId, dias, limite }) {
      const [linhas] = await db.query(rankingSql("purchases", "purchased_at"), [companyId, dias, limite]);
      return linhas;
    },

    async maisAlugados({ companyId, dias, limite }) {
      const [linhas] = await db.query(rankingSql("loans", "loaned_at"), [companyId, dias, limite]);
      return linhas;
    },

    async temAluguelEmAberto(companyId, id) {
      const [[linha]] = await db.query(
        "SELECT EXISTS (SELECT 1 FROM loans WHERE company_id = ? AND game_id = ? AND returned_at IS NULL) AS sim",
        [companyId, id]
      );
      return Boolean(linha.sim);
    },

    async retirar(companyId, id) {
      await db.query("UPDATE games SET deleted_at = NOW() WHERE company_id = ? AND id = ? AND deleted_at IS NULL", [
        companyId,
        id,
      ]);
    },
  };
}
