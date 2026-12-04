// Consultas da tabela companies (ADR 0009).
//
// "Vínculo" é a empresa vista por um usuário: os dados dela, o papel dele nela e
// se ele está suspenso nela. Empresa desativada ou vínculo encerrado = null.

// Suspenso na empresa = tem algum aluguel payment_overdue nela (view loans_status, ADR 0005).
const COLUNAS_VINCULO = `
  c.id, c.name, c.created_at, cu.role,
  EXISTS (
    SELECT 1 FROM loans_status AS ls
    WHERE ls.company_id = c.id AND ls.user_id = cu.user_id AND ls.status = 'payment_overdue'
  ) AS is_suspended`;

const FROM_VINCULO = `
  FROM company_users AS cu
  JOIN companies AS c ON c.id = cu.company_id
  WHERE cu.deleted_at IS NULL AND c.deleted_at IS NULL`;

export function criarEmpresasRepository(db) {
  return {
    // Devolve o id gerado pelo banco.
    async inserir({ name }) {
      const [resultado] = await db.query("INSERT INTO companies (name) VALUES (?)", [name]);
      return resultado.insertId;
    },

    async buscarVinculo(companyId, userId) {
      const [linhas] = await db.query(
        `SELECT ${COLUNAS_VINCULO} ${FROM_VINCULO} AND cu.company_id = ? AND cu.user_id = ?`,
        [companyId, userId]
      );
      return linhas[0] ?? null;
    },

    // As empresas de que o usuário participa, em ordem de nome.
    async listarDoUsuario(userId) {
      const [linhas] = await db.query(
        `SELECT ${COLUNAS_VINCULO} ${FROM_VINCULO} AND cu.user_id = ? ORDER BY c.name, c.id`,
        [userId]
      );
      return linhas;
    },

    async atualizar(id, { name }) {
      await db.query("UPDATE companies SET name = ? WHERE id = ? AND deleted_at IS NULL", [name, id]);
    },

    async temAluguelEmAberto(id) {
      const [[linha]] = await db.query(
        "SELECT EXISTS (SELECT 1 FROM loans WHERE company_id = ? AND returned_at IS NULL) AS sim",
        [id]
      );
      return Boolean(linha.sim);
    },

    // Desativa a empresa e retira os anúncios dela. Os vínculos ficam como estão:
    // com a empresa desativada, eles deixam de valer. Chamar dentro de transação.
    async desativar(id) {
      await db.query("UPDATE companies SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL", [id]);
      await db.query("UPDATE games SET deleted_at = NOW() WHERE company_id = ? AND deleted_at IS NULL", [id]);
    },
  };
}
