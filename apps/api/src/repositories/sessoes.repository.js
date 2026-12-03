// Consultas da tabela sessions (ADR 0004).
//
// Aqui só entra o hash SHA-256 do token. O token em si fica apenas no cookie
// do navegador. expires_at é calculado pelo banco (created_at + 3 horas).

export function criarSessoesRepository(db) {
  return {
    async criar({ id, userId, tokenHash }) {
      await db.query("INSERT INTO sessions (id, user_id, token_hash) VALUES (?, ?, ?)", [id, userId, tokenHash]);
    },

    // Sessão válida + dono ativo, ou null. Vencida, encerrada ou de conta desativada = null.
    async buscarValidaPorTokenHash(tokenHash) {
      const [linhas] = await db.query(
        `SELECT s.id AS sessao_id, u.id, u.role
         FROM sessions AS s
         JOIN users AS u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.deleted_at IS NULL`,
        [tokenHash]
      );
      const linha = linhas[0];
      return linha ? { sessaoId: linha.sessao_id, usuario: { id: linha.id, role: linha.role } } : null;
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
