// Consultas da tabela company_users: quem participa de cada empresa (ADR 0009).
//
// Toda consulta recebe o companyId: um membro de outra empresa nunca aparece.

const COLUNAS = `
  cu.user_id, u.name, u.email, cu.role, cu.created_at AS joined_at,
  EXISTS (
    SELECT 1 FROM loans_status AS ls
    WHERE ls.company_id = cu.company_id AND ls.user_id = cu.user_id AND ls.status = 'payment_overdue'
  ) AS is_suspended`;

// Vínculo ativo de conta ativa.
const FROM_MEMBROS = `
  FROM company_users AS cu
  JOIN users AS u ON u.id = cu.user_id
  WHERE cu.company_id = ? AND cu.deleted_at IS NULL AND u.deleted_at IS NULL`;

export function criarMembrosRepository(db) {
  return {
    async listar({ companyId, search, role, limit, offset }) {
      const condicoes = [];
      const valores = [companyId];
      if (search) {
        condicoes.push("(u.name LIKE ? OR u.email LIKE ?)");
        const termo = `%${escaparLike(search)}%`;
        valores.push(termo, termo);
      }
      if (role) {
        condicoes.push("cu.role = ?");
        valores.push(role);
      }
      const filtros = condicoes.map((c) => ` AND ${c}`).join("");

      const [linhas] = await db.query(
        `SELECT ${COLUNAS} ${FROM_MEMBROS}${filtros} ORDER BY u.name, cu.user_id LIMIT ? OFFSET ?`,
        [...valores, limit, offset]
      );
      const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${FROM_MEMBROS}${filtros}`, valores);
      return { linhas, total: Number(total) };
    },

    async buscar(companyId, userId) {
      const [linhas] = await db.query(`SELECT ${COLUNAS} ${FROM_MEMBROS} AND cu.user_id = ?`, [companyId, userId]);
      return linhas[0] ?? null;
    },

    // Cria o vínculo ou, se a pessoa já saiu da empresa antes, reativa a mesma linha
    // com o papel novo (o UNIQUE (company_id, user_id) não deixa criar outra).
    async vincular(companyId, userId, role) {
      await db.query(
        `INSERT INTO company_users (company_id, user_id, role) VALUES (?, ?, ?) AS novo
         ON DUPLICATE KEY UPDATE role = novo.role, deleted_at = NULL, created_at = NOW()`,
        [companyId, userId, role]
      );
    },

    async alterarPapel(companyId, userId, role) {
      await db.query(
        "UPDATE company_users SET role = ? WHERE company_id = ? AND user_id = ? AND deleted_at IS NULL",
        [role, companyId, userId]
      );
    },

    async contarAdmins(companyId) {
      const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${FROM_MEMBROS} AND cu.role = 'admin'`, [
        companyId,
      ]);
      return Number(total);
    },

    // Encerra o vínculo e retira os anúncios da pessoa nesta empresa. Chamar dentro de transação.
    async remover(companyId, userId) {
      await db.query(
        "UPDATE company_users SET deleted_at = NOW() WHERE company_id = ? AND user_id = ? AND deleted_at IS NULL",
        [companyId, userId]
      );
      await db.query(
        "UPDATE games SET deleted_at = NOW() WHERE company_id = ? AND owner_id = ? AND deleted_at IS NULL",
        [companyId, userId]
      );
    },
  };
}

// No LIKE, % e _ são curingas. Quem busca "100%" quer o texto "100%", não "100 e qualquer coisa".
function escaparLike(texto) {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}
