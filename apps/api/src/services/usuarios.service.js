// Regras de negócio da conta da pessoa (docs/api/rotas.md, seção "Usuários").
//
// "ator" é quem está logado ({ id }) e "empresa" é a empresa ativa da sessão
// ({ id, role } ou null), vindos do middleware de autenticação. Cada pessoa só
// mexe na própria conta: quem cuida das pessoas da empresa é o admin, em /members.

import { erroDeValidacao, naoAutenticado, naoEncontrado, conflito } from "../errors/app-error.js";
import { formatarUsuario } from "../models/usuario.model.js";
import { montarConta } from "./conta.js";

export function criarUsuariosService({ repositorios, senha }) {
  const { usuarios } = repositorios;

  return {
    // POST /users. A conta nasce sem empresa: entra numa criando uma (POST /companies)
    // ou sendo adicionada por um admin (POST /members).
    async cadastrar({ name, email, password }) {
      const passwordHash = await senha.gerarHash(password);
      let id;
      try {
        id = await usuarios.inserir({ name, email, passwordHash });
      } catch (erro) {
        throw traduzirEmailRepetido(erro);
      }
      const usuario = await usuarios.buscarPorId(id);
      if (!usuario) {
        throw naoEncontrado("Usuário não encontrado.");
      }
      return formatarUsuario(usuario);
    },

    // GET /users/me
    async verMinhaConta(ator, empresa) {
      return montarConta(repositorios, ator.id, empresa?.id);
    },

    // PATCH /users/me. sessaoId é a sessão de quem fez a alteração: ela continua valendo.
    async alterar(ator, sessaoId, empresa, alteracao) {
      if ("password" in alteracao) {
        if (!("current_password" in alteracao)) {
          throw erroDeValidacao([{ field: "current_password", message: "Obrigatório para trocar a senha." }]);
        }
        const hashAtual = await usuarios.buscarHashDaSenha(ator.id);
        if (!(await senha.conferirSenha(alteracao.current_password, hashAtual))) {
          throw naoAutenticado("A senha atual está errada.", "WRONG_CURRENT_PASSWORD");
        }
      }

      const campos = {};
      for (const nome of ["name", "email"]) {
        if (nome in alteracao) {
          campos[nome] = alteracao[nome];
        }
      }
      if ("password" in alteracao) {
        campos.password_hash = await senha.gerarHash(alteracao.password);
      }

      try {
        await repositorios.emTransacao(async (tx) => {
          await tx.usuarios.atualizar(ator.id, campos);
          if ("password" in alteracao) {
            // Troca de senha encerra as outras sessões desse usuário (ADR 0004).
            await tx.sessoes.apagarDoUsuarioExceto(ator.id, sessaoId);
          }
        });
      } catch (erro) {
        throw traduzirEmailRepetido(erro);
      }

      return montarConta(repositorios, ator.id, empresa?.id);
    },

    // DELETE /users/me. Desativa (deleted_at), retira os anúncios em todas as
    // empresas e encerra as sessões.
    async desativar(ator) {
      if (await usuarios.temAluguelEmAberto(ator.id)) {
        throw conflito("HAS_OPEN_LOAN", "A conta tem aluguel em aberto. Devolva ou cancele antes de desativar.");
      }
      if (await usuarios.temJogoAlugadoPorOutro(ator.id)) {
        throw conflito(
          "GAME_CURRENTLY_LOANED",
          "Um jogo anunciado por esta conta está alugado agora. Espere a devolução antes de desativar."
        );
      }
      if (await usuarios.ehUnicoAdminDeAlgumaEmpresa(ator.id)) {
        throw conflito(
          "LAST_ADMIN",
          "Você é o único admin de uma empresa. Passe o papel de admin para outra pessoa ou desative a empresa antes."
        );
      }

      await repositorios.emTransacao(async (tx) => {
        await tx.usuarios.desativar(ator.id);
        await tx.sessoes.apagarTodasDoUsuario(ator.id);
      });
    },
  };
}

// O UNIQUE de users.email é a trava de verdade: mesmo com dois cadastros ao
// mesmo tempo, só um passa. A API só traduz o erro do banco.
function traduzirEmailRepetido(erro) {
  if (erro?.code === "ER_DUP_ENTRY") {
    return conflito("EMAIL_ALREADY_USED", "Já existe uma conta com esse e-mail.");
  }
  return erro;
}
