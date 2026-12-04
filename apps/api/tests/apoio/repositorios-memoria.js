// Repositórios em memória, com os mesmos métodos de src/repositories/.
//
// Deixam testar as rotas e as regras sem MySQL. O SQL de verdade é conferido
// em tests/integracao.mysql.test.js, contra o banco local.

function erroDeEmailRepetido() {
  return Object.assign(new Error("Duplicate entry for key 'users.uq_users_email'"), { code: "ER_DUP_ENTRY" });
}

export function criarRepositoriosEmMemoria() {
  const usuarios = new Map(); // id -> { id, name, email, password_hash, role, created_at, deleted_at }
  const sessoes = new Map(); // id -> { id, user_id, token_hash, expires_at }

  // Situações que no banco dependem de aluguéis e jogos (ainda sem rotas).
  const suspensos = new Set();
  const comAluguelEmAberto = new Set();
  const comJogoAlugadoPorOutro = new Set();
  const jogosRetirados = new Set(); // ids de donos cujos anúncios foram retirados

  const ativo = (id) => {
    const usuario = usuarios.get(id);
    return usuario && !usuario.deleted_at ? usuario : null;
  };
  const publico = (u) => ({ ...u, is_suspended: suspensos.has(u.id) ? 1 : 0 });

  const repositorios = {
    usuarios: {
      async inserir({ id, name, email, passwordHash }) {
        if ([...usuarios.values()].some((u) => u.email === email)) {
          throw erroDeEmailRepetido();
        }
        usuarios.set(id, {
          id,
          name,
          email,
          password_hash: passwordHash,
          role: "member",
          created_at: new Date(),
          deleted_at: null,
        });
      },
      async buscarPorId(id) {
        const usuario = ativo(id);
        return usuario ? publico(usuario) : null;
      },
      async buscarCredenciaisPorEmail(email) {
        const usuario = [...usuarios.values()].find((u) => u.email === email && !u.deleted_at);
        return usuario ? { id: usuario.id, password_hash: usuario.password_hash } : null;
      },
      async buscarHashDaSenha(id) {
        return ativo(id)?.password_hash ?? null;
      },
      async listar({ search, role, limit, offset }) {
        const termo = search?.toLowerCase();
        const filtrados = [...usuarios.values()]
          .filter((u) => !u.deleted_at)
          .filter((u) => !role || u.role === role)
          .filter((u) => !termo || u.name.toLowerCase().includes(termo) || u.email.includes(termo))
          .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
        return { linhas: filtrados.slice(offset, offset + limit).map(publico), total: filtrados.length };
      },
      async atualizar(id, campos) {
        const usuario = ativo(id);
        if (!usuario) {
          return;
        }
        if (campos.email && [...usuarios.values()].some((u) => u.email === campos.email && u.id !== id)) {
          throw erroDeEmailRepetido();
        }
        Object.assign(usuario, campos);
      },
      async temAluguelEmAberto(id) {
        return comAluguelEmAberto.has(id);
      },
      async temJogoAlugadoPorOutro(id) {
        return comJogoAlugadoPorOutro.has(id);
      },
      async desativar(id) {
        const usuario = ativo(id);
        if (usuario) {
          usuario.deleted_at = new Date();
          jogosRetirados.add(id);
        }
      },
    },

    sessoes: {
      async criar({ id, userId, tokenHash }) {
        sessoes.set(id, { id, user_id: userId, token_hash: tokenHash, expires_at: Date.now() + 3 * 60 * 60 * 1000 });
      },
      async buscarValidaPorTokenHash(tokenHash) {
        const sessao = [...sessoes.values()].find((s) => s.token_hash === tokenHash);
        const usuario = sessao && ativo(sessao.user_id);
        if (!sessao || sessao.expires_at <= Date.now() || !usuario) {
          return null;
        }
        return { sessaoId: sessao.id, usuario: { id: usuario.id, role: usuario.role } };
      },
      async apagar(id) {
        sessoes.delete(id);
      },
      async apagarDoUsuarioExceto(userId, sessaoIdMantida) {
        for (const s of [...sessoes.values()]) {
          if (s.user_id === userId && s.id !== sessaoIdMantida) sessoes.delete(s.id);
        }
      },
      async apagarTodasDoUsuario(userId) {
        for (const s of [...sessoes.values()]) {
          if (s.user_id === userId) sessoes.delete(s.id);
        }
      },
      async apagarVencidasDoUsuario(userId) {
        for (const s of [...sessoes.values()]) {
          if (s.user_id === userId && s.expires_at <= Date.now()) sessoes.delete(s.id);
        }
      },
    },

    // Em memória não há o que desfazer: só repassa os mesmos repositórios.
    async emTransacao(fn) {
      return fn(repositorios);
    },
  };

  // Atalhos para os testes montarem cada situação.
  const controle = {
    usuarios,
    sessoes,
    suspensos,
    comAluguelEmAberto,
    comJogoAlugadoPorOutro,
    jogosRetirados,
    tornarAdmin(id) {
      usuarios.get(id).role = "admin";
    },
    vencerSessoesDe(userId) {
      for (const s of sessoes.values()) {
        if (s.user_id === userId) s.expires_at = Date.now() - 1000;
      }
    },
  };

  return { repositorios, controle };
}
