// Regras de negócio das empresas (docs/api/rotas.md, seção "Empresas", ADR 0009).
//
// As rotas de /companies não dependem da empresa ativa: cada uma diz qual empresa
// é pelo id do caminho. Quem não participa da empresa recebe 404, para não saber
// que ela existe. Quem participa, mas não é admin, recebe 403.

import { naoEncontrado, semPermissao, conflito } from "../errors/app-error.js";
import { formatarEmpresa } from "../models/empresa.model.js";

export function criarEmpresasService({ repositorios }) {
  const { empresas } = repositorios;

  async function buscarVinculo(ator, id) {
    const vinculo = await empresas.buscarVinculo(id, ator.id);
    if (!vinculo) {
      throw naoEncontrado("Empresa não encontrada.");
    }
    return vinculo;
  }

  async function exigirAdminDa(ator, id) {
    const vinculo = await buscarVinculo(ator, id);
    if (vinculo.role !== "admin") {
      throw semPermissao("Só um admin da empresa pode fazer isto.");
    }
    return vinculo;
  }

  return {
    // POST /companies. Quem cria vira o primeiro admin, na mesma transação.
    async criar(ator, { name }) {
      const id = await repositorios.emTransacao(async (tx) => {
        const novaId = await tx.empresas.inserir({ name });
        await tx.membros.vincular(novaId, ator.id, "admin");
        return novaId;
      });
      return formatarEmpresa(await buscarVinculo(ator, id));
    },

    // GET /companies: as empresas de quem está logado.
    async listarMinhas(ator) {
      const linhas = await empresas.listarDoUsuario(ator.id);
      return { data: linhas.map(formatarEmpresa) };
    },

    // GET /companies/:id
    async ver(ator, id) {
      return formatarEmpresa(await buscarVinculo(ator, id));
    },

    // PATCH /companies/:id
    async alterar(ator, id, { name }) {
      await exigirAdminDa(ator, id);
      await empresas.atualizar(id, { name });
      return formatarEmpresa(await buscarVinculo(ator, id));
    },

    // DELETE /companies/:id. Desativa a empresa e retira os anúncios dela. Quem
    // estava com ela ativa continua logado, sem empresa ativa.
    async desativar(ator, id) {
      await exigirAdminDa(ator, id);
      if (await empresas.temAluguelEmAberto(id)) {
        throw conflito(
          "HAS_OPEN_LOAN",
          "A empresa tem aluguel em aberto. Os aluguéis precisam ser devolvidos antes de desativar."
        );
      }
      await repositorios.emTransacao(async (tx) => {
        await tx.empresas.desativar(id);
        await tx.sessoes.soltarEmpresa(id);
      });
    },
  };
}
