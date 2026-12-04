// Repositórios em memória, com os mesmos métodos de src/repositories/.
//
// Deixam testar as rotas e as regras sem MySQL. O SQL de verdade é conferido
// em tests/integracao.mysql.test.js, contra o banco local.

function erroDeEmailRepetido() {
  return Object.assign(new Error("Duplicate entry for key 'users.uq_users_email'"), { code: "ER_DUP_ENTRY" });
}

const chave = (companyId, userId) => `${companyId}:${userId}`;

export function criarRepositoriosEmMemoria() {
  const usuarios = new Map(); // id -> { id, name, email, password_hash, created_at, deleted_at }
  const empresas = new Map(); // id -> { id, name, created_at, deleted_at }
  const vinculos = new Map(); // "empresa:usuario" -> { company_id, user_id, role, created_at, deleted_at }
  const sessoes = new Map(); // id -> { id, user_id, company_id, token_hash, expires_at }
  const proximo = { usuario: 1, empresa: 1, sessao: 1 };

  // Situações que no banco dependem de aluguéis e jogos (ainda sem rotas).
  // Todas por "empresa:usuario", porque no banco tudo isso é por empresa.
  const suspensos = new Set();
  const comAluguelEmAberto = new Set();
  const comJogoAlugadoPorOutro = new Set();
  const jogosRetirados = []; // { company_id, owner_id }: cada UPDATE games SET deleted_at

  const usuarioAtivo = (id) => {
    const u = usuarios.get(id);
    return u && !u.deleted_at ? u : null;
  };
  const empresaAtiva = (id) => {
    const c = empresas.get(id);
    return c && !c.deleted_at ? c : null;
  };
  // Vínculo ativo, de empresa ativa e conta ativa.
  const vinculoAtivo = (companyId, userId) => {
    const v = vinculos.get(chave(companyId, userId));
    return v && !v.deleted_at && empresaAtiva(companyId) && usuarioAtivo(userId) ? v : null;
  };
  const publico = (u) => ({ id: u.id, name: u.name, email: u.email, created_at: u.created_at });
  const comoVinculo = (v) => {
    const c = empresas.get(v.company_id);
    return {
      id: c.id,
      name: c.name,
      created_at: c.created_at,
      role: v.role,
      is_suspended: suspensos.has(chave(v.company_id, v.user_id)) ? 1 : 0,
    };
  };
  const comoMembro = (v) => {
    const u = usuarios.get(v.user_id);
    return {
      user_id: u.id,
      name: u.name,
      email: u.email,
      role: v.role,
      joined_at: v.created_at,
      is_suspended: suspensos.has(chave(v.company_id, v.user_id)) ? 1 : 0,
    };
  };
  const membrosDa = (companyId) =>
    [...vinculos.values()].filter((v) => v.company_id === companyId && vinculoAtivo(companyId, v.user_id));
  const casa = (conjunto, userId, companyId) =>
    companyId === null
      ? [...conjunto].some((k) => k.endsWith(`:${userId}`))
      : conjunto.has(chave(companyId, userId));

  const repositorios = {
    usuarios: {
      async inserir({ name, email, passwordHash }) {
        if ([...usuarios.values()].some((u) => u.email === email)) {
          throw erroDeEmailRepetido();
        }
        const id = proximo.usuario++;
        usuarios.set(id, { id, name, email, password_hash: passwordHash, created_at: new Date(), deleted_at: null });
        return id;
      },
      async buscarPorId(id) {
        const u = usuarioAtivo(id);
        return u ? publico(u) : null;
      },
      async buscarCredenciaisPorEmail(email) {
        const u = [...usuarios.values()].find((x) => x.email === email && !x.deleted_at);
        return u ? { id: u.id, password_hash: u.password_hash } : null;
      },
      async buscarIdPorEmail(email) {
        return [...usuarios.values()].find((x) => x.email === email && !x.deleted_at)?.id ?? null;
      },
      async buscarHashDaSenha(id) {
        return usuarioAtivo(id)?.password_hash ?? null;
      },
      async atualizar(id, campos) {
        const u = usuarioAtivo(id);
        if (!u) {
          return;
        }
        if (campos.email && [...usuarios.values()].some((x) => x.email === campos.email && x.id !== id)) {
          throw erroDeEmailRepetido();
        }
        Object.assign(u, campos);
      },
      async temAluguelEmAberto(id, companyId = null) {
        return casa(comAluguelEmAberto, id, companyId);
      },
      async temJogoAlugadoPorOutro(id, companyId = null) {
        return casa(comJogoAlugadoPorOutro, id, companyId);
      },
      async ehUnicoAdminDeAlgumaEmpresa(id) {
        return [...vinculos.values()].some(
          (v) =>
            v.user_id === id &&
            v.role === "admin" &&
            vinculoAtivo(v.company_id, id) &&
            !membrosDa(v.company_id).some((o) => o.user_id !== id && o.role === "admin")
        );
      },
      async desativar(id) {
        const u = usuarioAtivo(id);
        if (u) {
          u.deleted_at = new Date();
          jogosRetirados.push({ company_id: null, owner_id: id });
        }
      },
    },

    empresas: {
      async inserir({ name }) {
        const id = proximo.empresa++;
        empresas.set(id, { id, name, created_at: new Date(), deleted_at: null });
        return id;
      },
      async buscarVinculo(companyId, userId) {
        const v = vinculoAtivo(companyId, userId);
        return v ? comoVinculo(v) : null;
      },
      async listarDoUsuario(userId) {
        return [...vinculos.values()]
          .filter((v) => v.user_id === userId && vinculoAtivo(v.company_id, userId))
          .map(comoVinculo)
          .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
      },
      async atualizar(id, { name }) {
        const c = empresaAtiva(id);
        if (c) c.name = name;
      },
      async temAluguelEmAberto(id) {
        return [...comAluguelEmAberto].some((k) => k.startsWith(`${id}:`));
      },
      async desativar(id) {
        const c = empresaAtiva(id);
        if (c) {
          c.deleted_at = new Date();
          jogosRetirados.push({ company_id: id, owner_id: null });
        }
      },
    },

    membros: {
      async listar({ companyId, search, role, limit, offset }) {
        const termo = search?.toLowerCase();
        const filtrados = membrosDa(companyId)
          .map(comoMembro)
          .filter((m) => !role || m.role === role)
          .filter((m) => !termo || m.name.toLowerCase().includes(termo) || m.email.includes(termo))
          .sort((a, b) => a.name.localeCompare(b.name) || a.user_id - b.user_id);
        return { linhas: filtrados.slice(offset, offset + limit), total: filtrados.length };
      },
      async buscar(companyId, userId) {
        const v = vinculoAtivo(companyId, userId);
        return v ? comoMembro(v) : null;
      },
      async vincular(companyId, userId, role) {
        const existente = vinculos.get(chave(companyId, userId));
        if (existente) {
          Object.assign(existente, { role, deleted_at: null, created_at: new Date() });
        } else {
          vinculos.set(chave(companyId, userId), {
            company_id: companyId,
            user_id: userId,
            role,
            created_at: new Date(),
            deleted_at: null,
          });
        }
      },
      async alterarPapel(companyId, userId, role) {
        const v = vinculoAtivo(companyId, userId);
        if (v) v.role = role;
      },
      async contarAdmins(companyId) {
        return membrosDa(companyId).filter((v) => v.role === "admin").length;
      },
      async remover(companyId, userId) {
        const v = vinculoAtivo(companyId, userId);
        if (v) {
          v.deleted_at = new Date();
          jogosRetirados.push({ company_id: companyId, owner_id: userId });
        }
      },
    },

    sessoes: {
      async criar({ userId, companyId, tokenHash }) {
        const id = proximo.sessao++;
        sessoes.set(id, {
          id,
          user_id: userId,
          company_id: companyId,
          token_hash: tokenHash,
          expires_at: Date.now() + 3 * 60 * 60 * 1000,
        });
      },
      async buscarValidaPorTokenHash(tokenHash) {
        const s = [...sessoes.values()].find((x) => x.token_hash === tokenHash);
        if (!s || s.expires_at <= Date.now() || !usuarioAtivo(s.user_id)) {
          return null;
        }
        const v = s.company_id ? vinculoAtivo(s.company_id, s.user_id) : null;
        return {
          sessaoId: s.id,
          usuario: { id: s.user_id },
          empresa: v ? { id: v.company_id, role: v.role } : null,
        };
      },
      async trocarEmpresa(id, companyId) {
        sessoes.get(id).company_id = companyId;
      },
      async soltarEmpresa(companyId, userId = null) {
        for (const s of sessoes.values()) {
          if (s.company_id === companyId && (userId === null || s.user_id === userId)) s.company_id = null;
        }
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

  // Atalhos para os testes montarem cada situação. Os conjuntos usam "empresa:usuario".
  const controle = {
    usuarios,
    empresas,
    vinculos,
    sessoes,
    jogosRetirados,
    chave,
    suspender: (companyId, userId) => suspensos.add(chave(companyId, userId)),
    abrirAluguel: (companyId, userId) => comAluguelEmAberto.add(chave(companyId, userId)),
    alugarJogoDe: (companyId, userId) => comJogoAlugadoPorOutro.add(chave(companyId, userId)),
    vencerSessoesDe(userId) {
      for (const s of sessoes.values()) {
        if (s.user_id === userId) s.expires_at = Date.now() - 1000;
      }
    },
  };

  return { repositorios, controle };
}
