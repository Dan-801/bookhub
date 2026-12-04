// Consultas da tabela sessions (ADR 0004).
//
// Aqui só entra o hash SHA-256 do token. O token em si fica apenas no cookie
// do navegador. expires_at é calculado pelo banco (created_at + 3 horas).
// company_id é a empresa ativa da sessão (ADR 0009), ou NULL sem empresa escolhida.

export function criarSessoesRepository(db) {
  return {
    async criar({ userId, companyId, tokenHash }) {
      await db.query("INSERT INTO sessions (user_id, company_id, token_hash) VALUES (?, ?, ?)", [
        userId,
        companyId,
        tokenHash,
      ]);
    },

    // Sessão válida de conta ativa, ou null. Vencida, encerrada ou de conta desativada = null.
    // A empresa só vale se a empresa e o vínculo continuam ativos; senão, empresa = null.
    async buscarValidaPorTokenHash(tokenHash) {
      const [linhas] = await db.query(
        `SELECT s.id AS sessao_id, s.user_id, c.id AS company_id, cu.role
         FROM sessions AS s
         JOIN users AS u ON u.id = s.user_id
         LEFT JOIN company_users AS cu
           ON cu.company_id = s.company_id AND cu.user_id = s.user_id AND cu.deleted_at IS NULL
         LEFT JOIN companies AS c
           ON c.id = cu.company_id AND c.deleted_at IS NULL
         WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.deleted_at IS NULL`,
        [tokenHash]
      );
      const linha = linhas[0];
      if (!linha) {
        return null;
      }
      return {
        sessaoId: linha.sessao_id,
        usuario: { id: linha.user_id },
        empresa: linha.company_id ? { id: linha.company_id, role: linha.role } : null,
      };
    },

    async trocarEmpresa(id, companyId) {
      await db.query("UPDATE sessions SET company_id = ? WHERE id = ?", [companyId, id]);
    },

    // Quem sai de uma empresa (ou a empresa é desativada) continua logado, mas sem
    // empresa ativa. Sem userId, vale para todos os membros da empresa.
    async soltarEmpresa(companyId, userId = null) {
      await db.query("UPDATE sessions SET company_id = NULL WHERE company_id = ? AND (? IS NULL OR user_id = ?)", [
        companyId,
        userId,
        userId,
      ]);
    },

    async apagar(id) {
      await db.query("DELETE FROM sessions WHERE id = ?", [id]);
    },

    // Troca de senha: encerra as outras sessões e mantém a de quem fez a troca.
    async apagarDoUsuarioExceto(userId, sessaoIdMantida) {
      await db.query("DELETE FROM sessions WHERE user_id = ? AND id <> ?", [userId, sessaoIdMantida]);
    },

    // Desativação da conta: encerra todas.
    async apagarTodasDoUsuario(userId) {
      await db.query("DELETE FROM sessions WHERE user_id = ?", [userId]);
    },

    // Faxina no login: as sessões vencidas desse usuário não servem para mais nada.
    async apagarVencidasDoUsuario(userId) {
      await db.query("DELETE FROM sessions WHERE user_id = ? AND expires_at <= NOW()", [userId]);
    },
  };
}
