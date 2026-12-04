// Consultas de loans e loan_payments. O status, os meses pagos e os prazos vêm da
// view loans_status (ADR 0005): a regra fica num lugar só, no banco.
//
// Toda consulta recebe o companyId (ADR 0009). O histórico mostra o jogo mesmo
// depois de retirado o anúncio: aluguel é histórico.

const COLUNAS = `
  ls.loan_id AS id, ls.status, ls.game_id, g.name AS game_name,
  ls.user_id, u.name AS user_name, g.owner_id, o.name AS owner_name,
  ls.rental_price, ls.loaned_at, ls.returned_at, ls.months_paid, ls.paid_until, ls.renewal_deadline`;

const FROM_ALUGUEIS = `
  FROM loans_status AS ls
  JOIN games AS g ON g.id = ls.game_id
  JOIN users AS u ON u.id = ls.user_id
  JOIN users AS o ON o.id = g.owner_id
  WHERE ls.company_id = ?`;

const COLUNAS_PAGAMENTO = `
  p.id, p.period_number, p.period_start, p.period_end, p.amount, p.paid_at,
  p.marked_by, m.name AS marked_by_name`;

export function criarAlugueisRepository(db) {
  return {
    // visivelPara: id de quem pode ver só os próprios (os que alugou e os dos jogos
    // que anuncia). null = todos da empresa (admin).
    async listar({ companyId, visivelPara, status, userId, gameId, limit, offset }) {
      const condicoes = [];
      const valores = [companyId];
      if (visivelPara) {
        condicoes.push("(ls.user_id = ? OR g.owner_id = ?)");
        valores.push(visivelPara, visivelPara);
      }
      if (status) {
        condicoes.push("ls.status = ?");
        valores.push(status);
      }
      if (userId) {
        condicoes.push("ls.user_id = ?");
        valores.push(userId);
      }
      if (gameId) {
        condicoes.push("ls.game_id = ?");
        valores.push(gameId);
      }
      const filtros = condicoes.map((c) => ` AND ${c}`).join("");
      const [linhas] = await db.query(
        `SELECT ${COLUNAS} ${FROM_ALUGUEIS}${filtros} ORDER BY ls.loaned_at DESC, ls.loan_id DESC LIMIT ? OFFSET ?`,
        [...valores, limit, offset]
      );
      const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${FROM_ALUGUEIS}${filtros}`, valores);
      return { linhas, total: Number(total) };
    },

    async buscar(companyId, id) {
      const [linhas] = await db.query(`SELECT ${COLUNAS} ${FROM_ALUGUEIS} AND ls.loan_id = ?`, [companyId, id]);
      return linhas[0] ?? null;
    },

    async temAbertoDoJogo(companyId, userId, gameId) {
      const [[linha]] = await db.query(
        `SELECT EXISTS (
           SELECT 1 FROM loans WHERE company_id = ? AND user_id = ? AND game_id = ? AND returned_at IS NULL
         ) AS sim`,
        [companyId, userId, gameId]
      );
      return Boolean(linha.sim);
    },

    // Devolve o id. Lança ER_DUP_ENTRY se já há aluguel aberto do jogo para o usuário
    // (UNIQUE user_id, game_id, open_flag).
    async inserir({ companyId, userId, gameId, rentalPrice }) {
      const [resultado] = await db.query(
        "INSERT INTO loans (company_id, user_id, game_id, rental_price) VALUES (?, ?, ?, ?)",
        [companyId, userId, gameId, rentalPrice]
      );
      return resultado.insertId;
    },

    // Trava a linha do aluguel até o fim da transação: dois pagamentos ao mesmo tempo
    // esperam um pelo outro. Chamar dentro de transação.
    async travar(companyId, id) {
      const [linhas] = await db.query(
        "SELECT id, returned_at, rental_price FROM loans WHERE company_id = ? AND id = ? FOR UPDATE",
        [companyId, id]
      );
      return linhas[0] ?? null;
    },

    // Último mês pago, com "ainda não começou" calculado pelo relógio do banco.
    async ultimoPagamento(loanId) {
      const [linhas] = await db.query(
        `SELECT period_number, period_end, period_start > NOW() AS ainda_nao_comecou
         FROM loan_payments WHERE loan_id = ? ORDER BY period_number DESC LIMIT 1`,
        [loanId]
      );
      const linha = linhas[0];
      return linha ? { ...linha, ainda_nao_comecou: Boolean(linha.ainda_nao_comecou) } : null;
    },

    // periodStart null = agora (1º mês). O banco calcula o period_end (+30 dias).
    async inserirPagamento({ companyId, loanId, periodNumber, periodStart, amount, markedBy }) {
      const [resultado] = await db.query(
        `INSERT INTO loan_payments (company_id, loan_id, period_number, period_start, amount, marked_by)
         VALUES (?, ?, ?, COALESCE(?, NOW()), ?, ?)`,
        [companyId, loanId, periodNumber, periodStart, amount, markedBy]
      );
      return resultado.insertId;
    },

    async buscarPagamento(id) {
      const [linhas] = await db.query(
        `SELECT ${COLUNAS_PAGAMENTO} FROM loan_payments AS p JOIN users AS m ON m.id = p.marked_by WHERE p.id = ?`,
        [id]
      );
      return linhas[0] ?? null;
    },

    async listarPagamentos(loanId) {
      const [linhas] = await db.query(
        `SELECT ${COLUNAS_PAGAMENTO} FROM loan_payments AS p JOIN users AS m ON m.id = p.marked_by
         WHERE p.loan_id = ? ORDER BY p.period_number`,
        [loanId]
      );
      return linhas;
    },

    // Devolve true se encerrou agora; false se já estava encerrado.
    async encerrar(companyId, id) {
      const [resultado] = await db.query(
        "UPDATE loans SET returned_at = NOW() WHERE company_id = ? AND id = ? AND returned_at IS NULL",
        [companyId, id]
      );
      return resultado.affectedRows === 1;
    },

    // Aluguel aberto do jogo para o usuário, travado até o fim da transação (compra).
    async travarAbertoDoJogo(companyId, userId, gameId) {
      const [linhas] = await db.query(
        `SELECT id FROM loans WHERE company_id = ? AND user_id = ? AND game_id = ? AND returned_at IS NULL FOR UPDATE`,
        [companyId, userId, gameId]
      );
      return linhas[0]?.id ?? null;
    },
  };
}
