// Consultas da tabela users (a conta da pessoa). Todo valor entra por placeholder (?),
// nunca concatenado.
//
// "db" pode ser o pool ou uma conexão dentro de transação: os dois têm .query().
// O papel e a suspensão são por empresa: ficam em empresas e membros.repository.

const COLUNAS_PUBLICAS = "u.id, u.name, u.email, u.created_at";

// Só estes campos podem ir para o UPDATE. O nome da coluna nunca vem de quem chamou.
const COLUNAS_ALTERAVEIS = ["name", "email", "password_hash"];

export function criarUsuariosRepository(db) {
  return {
    // Devolve o id gerado pelo banco. Lança ER_DUP_ENTRY se o e-mail já existe
    // (inclusive em conta desativada).
    async inserir({ name, email, passwordHash }) {
      const [resultado] = await db.query("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)", [
        name,
        email,
        passwordHash,
      ]);
      return resultado.insertId;
    },

    // Usuário ativo, ou null se não existe ou está desativado.
    async buscarPorId(id) {
      const [linhas] = await db.query(
        `SELECT ${COLUNAS_PUBLICAS} FROM users AS u WHERE u.id = ? AND u.deleted_at IS NULL`,
        [id]
      );
      return linhas[0] ?? null;
    },

    // Para o login. Conta desativada não entra.
    async buscarCredenciaisPorEmail(email) {
      const [linhas] = await db.query(
        "SELECT id, password_hash FROM users WHERE email = ? AND deleted_at IS NULL",
        [email]
      );
      return linhas[0] ?? null;
    },

    // Para adicionar um membro pelo e-mail.
    async buscarIdPorEmail(email) {
      const [linhas] = await db.query("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL", [email]);
      return linhas[0]?.id ?? null;
    },

    async buscarHashDaSenha(id) {
      const [linhas] = await db.query("SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL", [id]);
      return linhas[0]?.password_hash ?? null;
    },

    // campos: { name?, email?, password_hash? }. Lança ER_DUP_ENTRY se o e-mail é de outra conta.
    async atualizar(id, campos) {
      const nomes = Object.keys(campos).filter((nome) => COLUNAS_ALTERAVEIS.includes(nome));
      if (nomes.length === 0) {
        return;
      }
      const set = nomes.map((nome) => `${nome} = ?`).join(", ");
      await db.query(`UPDATE users SET ${set} WHERE id = ? AND deleted_at IS NULL`, [
        ...nomes.map((nome) => campos[nome]),
        id,
      ]);
    },

    // Aluguel em aberto = returned_at vazio, inclusive inscrição ainda não paga.
    // Com companyId, só naquela empresa; sem ele, em qualquer uma.
    async temAluguelEmAberto(id, companyId = null) {
      const [[linha]] = await db.query(
        `SELECT EXISTS (
           SELECT 1 FROM loans
           WHERE user_id = ? AND returned_at IS NULL AND (? IS NULL OR company_id = ?)
         ) AS sim`,
        [id, companyId, companyId]
      );
      return Boolean(linha.sim);
    },

    // Algum jogo que o usuário anuncia está alugado agora por outra pessoa.
    // Com companyId, só naquela empresa; sem ele, em qualquer uma.
    async temJogoAlugadoPorOutro(id, companyId = null) {
      const [[linha]] = await db.query(
        `SELECT EXISTS (
           SELECT 1 FROM loans AS l
           JOIN games AS g ON g.id = l.game_id
           WHERE g.owner_id = ? AND l.user_id <> ? AND l.returned_at IS NULL
             AND (? IS NULL OR g.company_id = ?)
         ) AS sim`,
        [id, id, companyId, companyId]
      );
      return Boolean(linha.sim);
    },

    // É o único admin de alguma empresa ativa? Desativar a conta deixaria a empresa sem admin.
    async ehUnicoAdminDeAlgumaEmpresa(id) {
      const [[linha]] = await db.query(
        `SELECT EXISTS (
           SELECT 1
           FROM company_users AS cu
           JOIN companies AS c ON c.id = cu.company_id AND c.deleted_at IS NULL
           WHERE cu.user_id = ? AND cu.role = 'admin' AND cu.deleted_at IS NULL
             AND NOT EXISTS (
               SELECT 1
               FROM company_users AS outro
               JOIN users AS ou ON ou.id = outro.user_id AND ou.deleted_at IS NULL
               WHERE outro.company_id = cu.company_id AND outro.user_id <> cu.user_id
                 AND outro.role = 'admin' AND outro.deleted_at IS NULL
             )
         ) AS sim`,
        [id]
      );
      return Boolean(linha.sim);
    },

    // Desativa a conta e retira os anúncios dela em todas as empresas. Chamar dentro de transação.
    async desativar(id) {
      await db.query("UPDATE users SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL", [id]);
      await db.query("UPDATE games SET deleted_at = NOW() WHERE owner_id = ? AND deleted_at IS NULL", [id]);
    },
  };
}
