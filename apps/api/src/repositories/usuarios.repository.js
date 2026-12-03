// Consultas da tabela users. Todo valor entra por placeholder (?), nunca concatenado.
//
// "db" pode ser o pool ou uma conexão dentro de transação: os dois têm .query().

// Usuário suspenso = tem algum aluguel payment_overdue (view loans_status, ADR 0005).
const COLUNAS_PUBLICAS = `
  u.id, u.name, u.email, u.role, u.created_at,
  EXISTS (
    SELECT 1 FROM loans_status AS ls
    WHERE ls.user_id = u.id AND ls.status = 'payment_overdue'
  ) AS is_suspended`;

// Só estes campos podem ir para o UPDATE. O nome da coluna nunca vem de quem chamou.
const COLUNAS_ALTERAVEIS = ["name", "email", "password_hash", "role"];

export function criarUsuariosRepository(db) {
  return {
    // Lança ER_DUP_ENTRY se o e-mail já existe (inclusive em conta desativada).
    async inserir({ id, name, email, passwordHash }) {
      await db.query("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)", [
        id,
        name,
        email,
        passwordHash,
      ]);
    },

    // Usuário ativo, ou null se não existe ou está desativado.
    async buscarPorId(id) {
      const [linhas] = await db.query(
        `SELECT ${COLUNAS_PUBLICAS} FROM users AS u WHERE u.id = ? AND u.deleted_at IS NULL`,
        [id]
      );
      return linhas[0] ?? null;
    },

    // Para o login e para conferir a senha atual. Conta desativada não entra.
    async buscarCredenciaisPorEmail(email) {
      const [linhas] = await db.query(
        "SELECT id, password_hash FROM users WHERE email = ? AND deleted_at IS NULL",
        [email]
      );
      return linhas[0] ?? null;
    },

    async buscarHashDaSenha(id) {
      const [linhas] = await db.query("SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL", [id]);
      return linhas[0]?.password_hash ?? null;
    },

    async listar({ search, role, limit, offset }) {
      const condicoes = ["u.deleted_at IS NULL"];
      const valores = [];
      if (search) {
        condicoes.push("(u.name LIKE ? OR u.email LIKE ?)");
        const termo = `%${escaparLike(search)}%`;
        valores.push(termo, termo);
      }
      if (role) {
        condicoes.push("u.role = ?");
        valores.push(role);
      }
      const where = condicoes.join(" AND ");

      const [linhas] = await db.query(
        `SELECT ${COLUNAS_PUBLICAS} FROM users AS u WHERE ${where} ORDER BY u.name, u.id LIMIT ? OFFSET ?`,
        [...valores, limit, offset]
      );
      const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM users AS u WHERE ${where}`, valores);
      return { linhas, total: Number(total) };
    },

    // campos: { name?, email?, password_hash?, role? }. Lança ER_DUP_ENTRY se o e-mail é de outra conta.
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
    async temAluguelEmAberto(id) {
      const [[linha]] = await db.query(
        "SELECT EXISTS (SELECT 1 FROM loans WHERE user_id = ? AND returned_at IS NULL) AS sim",
        [id]
      );
      return Boolean(linha.sim);
    },

    // Algum jogo que o usuário anuncia está alugado agora por outra pessoa.
    async temJogoAlugadoPorOutro(id) {
      const [[linha]] = await db.query(
        `SELECT EXISTS (
           SELECT 1 FROM loans AS l
           JOIN games AS g ON g.id = l.game_id
           WHERE g.owner_id = ? AND l.user_id <> ? AND l.returned_at IS NULL
         ) AS sim`,
        [id, id]
      );
      return Boolean(linha.sim);
    },

    // Desativa a conta e retira os anúncios dela. Chamar dentro de transação.
    async desativar(id) {
      await db.query("UPDATE users SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL", [id]);
      await db.query("UPDATE games SET deleted_at = NOW() WHERE owner_id = ? AND deleted_at IS NULL", [id]);
    },
  };
}

// No LIKE, % e _ são curingas. Quem busca "100%" quer o texto "100%", não "100 e qualquer coisa".
function escaparLike(texto) {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}
