// Consultas de purchases. Toda consulta recebe o companyId (ADR 0009).
// A compra é vitalícia: aparece mesmo depois de retirado o anúncio do jogo.

const COLUNAS = `
  p.id, p.game_id, g.name AS game_name, p.user_id, u.name AS user_name,
  g.owner_id, o.name AS owner_name, p.sale_price, p.loan_id, p.purchased_at`;

const FROM_COMPRAS = `
  FROM purchases AS p
  JOIN games AS g ON g.id = p.game_id
  JOIN users AS u ON u.id = p.user_id
  JOIN users AS o ON o.id = g.owner_id
  WHERE p.company_id = ?`;

export function criarComprasRepository(db) {
  return {
    // visivelPara: id de quem vê só as próprias (as que fez e as dos jogos que
    // anuncia). null = todas da empresa (admin).
    async listar({ companyId, visivelPara, userId, gameId, limit, offset }) {
      const condicoes = [];
      const valores = [companyId];
      if (visivelPara) {
        condicoes.push("(p.user_id = ? OR g.owner_id = ?)");
        valores.push(visivelPara, visivelPara);
      }
      if (userId) {
        condicoes.push("p.user_id = ?");
        valores.push(userId);
      }
      if (gameId) {
        condicoes.push("p.game_id = ?");
        valores.push(gameId);
      }
      const filtros = condicoes.map((c) => ` AND ${c}`).join("");
      const [linhas] = await db.query(
        `SELECT ${COLUNAS} ${FROM_COMPRAS}${filtros} ORDER BY p.purchased_at DESC, p.id DESC LIMIT ? OFFSET ?`,
        [...valores, limit, offset]
      );
      const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${FROM_COMPRAS}${filtros}`, valores);
      return { linhas, total: Number(total) };
    },

    async buscar(companyId, id) {
      const [linhas] = await db.query(`SELECT ${COLUNAS} ${FROM_COMPRAS} AND p.id = ?`, [companyId, id]);
      return linhas[0] ?? null;
    },

    async jaComprou(companyId, userId, gameId) {
      const [[linha]] = await db.query(
        "SELECT EXISTS (SELECT 1 FROM purchases WHERE company_id = ? AND user_id = ? AND game_id = ?) AS sim",
        [companyId, userId, gameId]
      );
      return Boolean(linha.sim);
    },

    // Devolve o id. Lança ER_DUP_ENTRY se o usuário já comprou o jogo (UNIQUE user_id, game_id).
    async inserir({ companyId, userId, gameId, loanId, salePrice }) {
      const [resultado] = await db.query(
        "INSERT INTO purchases (company_id, user_id, game_id, loan_id, sale_price) VALUES (?, ?, ?, ?, ?)",
        [companyId, userId, gameId, loanId, salePrice]
      );
      return resultado.insertId;
    },
  };
}
