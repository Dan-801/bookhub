// Regras de negócio dos jogos anunciados (docs/api/rotas.md, seção "Obras (jogos)").
//
// "ator" é quem está logado ({ id }) e "empresa" é a empresa ativa ({ id, role }).
// O middleware já garantiu que há empresa ativa. Um jogo de outra empresa responde
// 404, como se não existisse (ADR 0009).

import { naoEncontrado, semPermissao, conflito } from "../errors/app-error.js";
import { formatarJogo, aplicarPrecos } from "../models/jogo.model.js";

export function criarJogosService({ repositorios, rawg }) {
  const { jogos, generos } = repositorios;

  async function buscarJogo(empresa, id) {
    const jogo = await jogos.buscar(empresa.id, id);
    if (!jogo) {
      throw naoEncontrado("Jogo não encontrado.");
    }
    return jogo;
  }

  // Monta a resposta de uma lista de linhas, com os gêneros de cada jogo.
  async function comGeneros(linhas) {
    const todos = await jogos.generosDe(linhas.map((l) => l.id));
    return linhas.map((linha) =>
      formatarJogo(
        linha,
        todos.filter((g) => g.game_id === linha.id)
      )
    );
  }

  async function ficha(empresa, id) {
    const [jogo] = await comGeneros([await buscarJogo(empresa, id)]);
    return jogo;
  }

  function exigirDonoOuAdmin(ator, empresa, jogo) {
    if (jogo.owner_id !== ator.id && empresa.role !== "admin") {
      throw semPermissao("Só o dono do anúncio ou um admin da empresa pode fazer isto.");
    }
  }

  return {
    // GET /rawg/games
    async buscarNoRawg(ator, empresa, { search, page }) {
      const { total, jogos: encontrados } = await rawg.buscarJogos({ search, page });
      const anunciados = await jogos.rawgIdsAnunciados(
        empresa.id,
        ator.id,
        encontrados.map((j) => j.rawg_id)
      );
      return {
        data: encontrados.map((j) => ({ ...j, already_listed: anunciados.has(j.rawg_id) })),
        page,
        total,
      };
    },

    // GET /games
    async listar(empresa, { search, genreId, ownerId, offer, page, limit, offset }) {
      const { linhas, total } = await jogos.listar({
        companyId: empresa.id,
        search,
        genreId,
        ownerId,
        offer,
        limit,
        offset,
      });
      return { data: await comGeneros(linhas), page, limit, total };
    },

    // GET /games/:id
    async ver(empresa, id) {
      return ficha(empresa, id);
    },

    // POST /games (só admin, conferido na rota). A ficha, a descrição e os gêneros vêm
    // do RAWG; o dono é quem está logado.
    async anunciar(ator, empresa, { rawgId, rental_price, sale_price }) {
      // Confere antes de chamar o RAWG: não gasta uma chamada à toa.
      if (await jogos.jaAnuncia(empresa.id, ator.id, rawgId)) {
        throw jaAnunciado();
      }
      const dados = await rawg.buscarJogo(rawgId);
      if (!dados) {
        throw naoEncontrado("Esse rawg_id não existe no RAWG.");
      }

      let id;
      try {
        id = await repositorios.emTransacao(async (tx) => {
          const genreIds = await tx.generos.garantirPorRawg(dados.genres);
          const novoId = await tx.jogos.inserir({
            companyId: empresa.id,
            ownerId: ator.id,
            rawgId,
            name: dados.name,
            releasedAt: dados.released_at,
            coverUrl: dados.cover_url,
            description: dados.description,
            rentalPrice: rental_price,
            salePrice: sale_price,
          });
          await tx.jogos.definirGeneros(novoId, genreIds);
          return novoId;
        });
      } catch (erro) {
        // Dois anúncios do mesmo jogo ao mesmo tempo: o UNIQUE do banco barra o segundo.
        if (erro?.code === "ER_DUP_ENTRY") {
          throw jaAnunciado();
        }
        throw erro;
      }
      return ficha(empresa, id);
    },

    // PATCH /games/:id
    async alterarPrecos(ator, empresa, id, alteracao) {
      const jogo = await buscarJogo(empresa, id);
      exigirDonoOuAdmin(ator, empresa, jogo);
      const finais = aplicarPrecos(jogo, alteracao);
      await jogos.atualizarPrecos(empresa.id, id, finais);
      return ficha(empresa, id);
    },

    // PUT /games/:id/genres. A lista enviada substitui a anterior.
    async definirGeneros(ator, empresa, id, genreIds) {
      const jogo = await buscarJogo(empresa, id);
      exigirDonoOuAdmin(ator, empresa, jogo);
      const existentes = await generos.idsExistentes(genreIds);
      if (existentes.length !== genreIds.length) {
        const faltando = genreIds.filter((g) => !existentes.includes(g));
        throw naoEncontrado(`Gênero não encontrado: ${faltando.join(", ")}.`);
      }
      await repositorios.emTransacao((tx) => tx.jogos.definirGeneros(id, genreIds));
      return ficha(empresa, id);
    },

    // DELETE /games/:id. Retira o anúncio (deleted_at); aluguéis e compras ficam no histórico.
    async retirar(ator, empresa, id) {
      const jogo = await buscarJogo(empresa, id);
      exigirDonoOuAdmin(ator, empresa, jogo);
      if (await jogos.temAluguelEmAberto(empresa.id, id)) {
        throw conflito("HAS_OPEN_LOAN", "O jogo tem aluguel em aberto. Espere a devolução antes de retirar o anúncio.");
      }
      await jogos.retirar(empresa.id, id);
    },
  };
}

function jaAnunciado() {
  return conflito(
    "GAME_ALREADY_LISTED",
    "Você já anuncia esse jogo nesta empresa (ou anunciou e retirou o anúncio)."
  );
}
