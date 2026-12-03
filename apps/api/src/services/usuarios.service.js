// Regras de negócio das contas (docs/api/rotas.md, seção "Usuários").
//
// "ator" é quem está logado: { id, role }, vindo do middleware de autenticação.

import { randomUUID } from "node:crypto";
import {
  erroDeValidacao,
  naoAutenticado,
  naoEncontrado,
  semPermissao,
  conflito,
} from "../errors/app-error.js";
import { formatarUsuario } from "../models/usuario.model.js";

export function criarUsuariosService({ repositorios, senha }) {
  const { usuarios } = repositorios;

  async function buscarAtivo(id) {
    const usuario = await usuarios.buscarPorId(id);
    if (!usuario) {
      throw naoEncontrado("Usuário não encontrado.");
    }
    return usuario;
  }

  return {
    // POST /users. Toda conta nova é member (o DEFAULT da coluna role).
    async cadastrar({ name, email, password }) {
      const id = randomUUID(); // UUID v4 gerado pela API (ADR 0001 e 0002)
      const passwordHash = await senha.gerarHash(password);
      try {
        await usuarios.inserir({ id, name, email, passwordHash });
      } catch (erro) {
        throw traduzirEmailRepetido(erro);
      }
      return formatarUsuario(await buscarAtivo(id));
    },

    // GET /users/me
    async verMinhaConta(ator) {
      return formatarUsuario(await buscarAtivo(ator.id));
    },

    // GET /users (o middleware já garantiu que é admin)
    async listar({ search, role, page, limit, offset }) {
      const { linhas, total } = await usuarios.listar({ search, role, limit, offset });
      return { data: linhas.map(formatarUsuario), page, limit, total };
    },

    // GET /users/:id
    async ver(ator, id) {
      exigirDonoOuAdmin(ator, id, "Você só pode ver a própria conta.");
      return formatarUsuario(await buscarAtivo(id));
    },

    // PATCH /users/:id. sessaoId é a sessão de quem fez a alteração: ela continua valendo.
    async alterar(ator, sessaoId, id, alteracao) {
      const propriaConta = ator.id === id;
      const ehAdmin = ator.role === "admin";

      exigirDonoOuAdmin(ator, id, "Você só pode alterar a própria conta.");
      if ("role" in alteracao && !ehAdmin) {
        throw semPermissao("Só um admin pode mudar o papel de um usuário.");
      }
      if (propriaConta && ehAdmin && alteracao.role === "member") {
        throw semPermissao("Um admin não pode tirar o próprio papel de admin.");
      }
      if ("password" in alteracao) {
        if (propriaConta && !("current_password" in alteracao)) {
          throw erroDeValidacao([{ field: "current_password", message: "Obrigatório para trocar a própria senha." }]);
        }
        if (!propriaConta && "current_password" in alteracao) {
          throw erroDeValidacao([
            { field: "current_password", message: "Só é usado para trocar a própria senha." },
          ]);
        }
      }

      await buscarAtivo(id);

      if (propriaConta && "password" in alteracao) {
        const hashAtual = await usuarios.buscarHashDaSenha(id);
        if (!(await senha.conferirSenha(alteracao.current_password, hashAtual))) {
          throw naoAutenticado("A senha atual está errada.", "WRONG_CURRENT_PASSWORD");
        }
      }

      const campos = {};
      for (const nome of ["name", "email", "role"]) {
        if (nome in alteracao) {
          campos[nome] = alteracao[nome];
        }
      }
      if ("password" in alteracao) {
        campos.password_hash = await senha.gerarHash(alteracao.password);
      }

      try {
        await repositorios.emTransacao(async (tx) => {
          await tx.usuarios.atualizar(id, campos);
          if ("password" in alteracao) {
            // Troca de senha encerra as outras sessões desse usuário (ADR 0004).
            await tx.sessoes.apagarDoUsuarioExceto(id, sessaoId);
          }
        });
      } catch (erro) {
        throw traduzirEmailRepetido(erro);
      }

      return formatarUsuario(await buscarAtivo(id));
    },

    // DELETE /users/:id. Desativa (deleted_at), retira os anúncios e encerra as sessões.
    async desativar(ator, id) {
      exigirDonoOuAdmin(ator, id, "Você só pode desativar a própria conta.");
      await buscarAtivo(id);

      if (await usuarios.temAluguelEmAberto(id)) {
        throw conflito("HAS_OPEN_LOAN", "A conta tem aluguel em aberto. Devolva ou cancele antes de desativar.");
      }
      if (await usuarios.temJogoAlugadoPorOutro(id)) {
        throw conflito(
          "GAME_CURRENTLY_LOANED",
          "Um jogo anunciado por esta conta está alugado agora. Espere a devolução antes de desativar."
        );
      }

      await repositorios.emTransacao(async (tx) => {
        await tx.usuarios.desativar(id);
        await tx.sessoes.apagarTodasDoUsuario(id);
      });
    },
  };
}

function exigirDonoOuAdmin(ator, id, mensagem) {
  if (ator.id !== id && ator.role !== "admin") {
    throw semPermissao(mensagem);
  }
}

// O UNIQUE de users.email é a trava de verdade: mesmo com dois cadastros ao
// mesmo tempo, só um passa. A API só traduz o erro do banco.
function traduzirEmailRepetido(erro) {
  if (erro?.code === "ER_DUP_ENTRY") {
    return conflito("EMAIL_ALREADY_USED", "Já existe uma conta com esse e-mail.");
  }
  return erro;
}
