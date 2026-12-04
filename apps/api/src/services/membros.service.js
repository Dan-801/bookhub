// Regras de negócio dos membros da empresa ativa (docs/api/rotas.md, seção
// "Membros da empresa", ADR 0009).
//
// "ator" é quem está logado ({ id }) e "empresa" é a empresa ativa ({ id, role }).
// O middleware já garantiu que há empresa ativa, e nas rotas só de admin, que
// o ator é admin dela.

import { naoEncontrado, semPermissao, conflito } from "../errors/app-error.js";
import { formatarMembro } from "../models/membro.model.js";

export function criarMembrosService({ repositorios }) {
  const { usuarios, membros } = repositorios;

  async function buscarMembro(empresa, userId) {
    const membro = await membros.buscar(empresa.id, userId);
    if (!membro) {
      throw naoEncontrado("Membro não encontrado nesta empresa.");
    }
    return membro;
  }

  function exigirProprioOuAdmin(ator, empresa, userId, mensagem) {
    if (ator.id !== userId && empresa.role !== "admin") {
      throw semPermissao(mensagem);
    }
  }

  return {
    // GET /members (admin)
    async listar(empresa, { search, role, page, limit, offset }) {
      const { linhas, total } = await membros.listar({ companyId: empresa.id, search, role, limit, offset });
      return { data: linhas.map(formatarMembro), page, limit, total };
    },

    // GET /members/:user_id (a própria pessoa ou um admin)
    async ver(ator, empresa, userId) {
      exigirProprioOuAdmin(ator, empresa, userId, "Você só pode ver o próprio vínculo.");
      return formatarMembro(await buscarMembro(empresa, userId));
    },

    // POST /members (admin). A pessoa precisa já ter conta. Quem saiu antes volta
    // com o papel novo.
    async adicionar(empresa, { email, role }) {
      const userId = await usuarios.buscarIdPorEmail(email);
      if (!userId) {
        throw naoEncontrado("Não existe conta ativa com esse e-mail.");
      }
      if (await membros.buscar(empresa.id, userId)) {
        throw conflito("ALREADY_MEMBER", "Essa pessoa já participa da empresa.");
      }
      await membros.vincular(empresa.id, userId, role);
      return formatarMembro(await buscarMembro(empresa, userId));
    },

    // PATCH /members/:user_id (admin)
    async alterarPapel(ator, empresa, userId, { role }) {
      // Como o admin não rebaixa a si mesmo, a empresa sempre fica com pelo menos um admin.
      if (ator.id === userId && role !== "admin") {
        throw semPermissao("Um admin não pode tirar o próprio papel de admin.");
      }
      await buscarMembro(empresa, userId);
      await membros.alterarPapel(empresa.id, userId, role);
      return formatarMembro(await buscarMembro(empresa, userId));
    },

    // DELETE /members/:user_id (a própria pessoa saindo, ou um admin removendo).
    // Encerra o vínculo e retira os anúncios dela nesta empresa. As sessões dela
    // nesta empresa ficam sem empresa ativa.
    async remover(ator, empresa, userId) {
      exigirProprioOuAdmin(ator, empresa, userId, "Você só pode sair da empresa, não remover outra pessoa.");
      const membro = await buscarMembro(empresa, userId);

      if (membro.role === "admin" && (await membros.contarAdmins(empresa.id)) === 1) {
        throw conflito("LAST_ADMIN", "A empresa ficaria sem admin. Passe o papel de admin para outra pessoa antes.");
      }
      if (await usuarios.temAluguelEmAberto(userId, empresa.id)) {
        throw conflito("HAS_OPEN_LOAN", "Essa pessoa tem aluguel em aberto nesta empresa.");
      }
      if (await usuarios.temJogoAlugadoPorOutro(userId, empresa.id)) {
        throw conflito("GAME_CURRENTLY_LOANED", "Um jogo dessa pessoa nesta empresa está alugado agora.");
      }

      await repositorios.emTransacao(async (tx) => {
        await tx.membros.remover(empresa.id, userId);
        await tx.sessoes.soltarEmpresa(empresa.id, userId);
      });
    },
  };
}
