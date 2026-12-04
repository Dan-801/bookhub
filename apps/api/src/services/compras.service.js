// Regras de negócio das compras (docs/api/rotas.md, seção "Compras").
// A compra é vitalícia. Tudo dentro da empresa ativa: compra de outra empresa responde 404.

import { naoEncontrado, conflito } from "../errors/app-error.js";
import { formatarCompra } from "../models/compra.model.js";
import { prepararConsumo, exigirNaoSerDono, jaComprado, exigirPodeVer, exigirFiltroProprio } from "./consumo.js";

export function criarComprasService({ repositorios }) {
  const { compras } = repositorios;

  async function buscarCompra(empresa, id) {
    const compra = await compras.buscar(empresa.id, id);
    if (!compra) {
      throw naoEncontrado("Compra não encontrada.");
    }
    return compra;
  }

  return {
    // POST /purchases. Se o cliente estava alugando o jogo, a compra encerra o aluguel
    // e guarda o loan_id dele, na mesma transação.
    async comprar(ator, empresa, pedido) {
      const { jogo, clienteId } = await prepararConsumo(repositorios, ator, empresa, pedido);

      if (jogo.sale_price === null) {
        throw conflito("SALE_NOT_OFFERED", "Esse jogo não é oferecido para venda.");
      }
      exigirNaoSerDono(jogo, clienteId);
      if (await compras.jaComprou(empresa.id, clienteId, jogo.id)) {
        throw jaComprado();
      }

      let id;
      try {
        id = await repositorios.emTransacao(async (tx) => {
          const loanId = await tx.alugueis.travarAbertoDoJogo(empresa.id, clienteId, jogo.id);
          if (loanId) {
            await tx.alugueis.encerrar(empresa.id, loanId);
          }
          return tx.compras.inserir({
            companyId: empresa.id,
            userId: clienteId,
            gameId: jogo.id,
            loanId,
            salePrice: jogo.sale_price,
          });
        });
      } catch (erro) {
        // Duas compras ao mesmo tempo: o UNIQUE (user_id, game_id) barra a segunda,
        // e a transação desfaz o encerramento do aluguel.
        if (erro?.code === "ER_DUP_ENTRY") {
          throw jaComprado();
        }
        throw erro;
      }
      return formatarCompra(await buscarCompra(empresa, id));
    },

    // GET /purchases. O membro vê as que fez e as dos jogos que anuncia; o admin, todas.
    async listar(ator, empresa, { userId, gameId, page, limit, offset }) {
      exigirFiltroProprio(ator, empresa, userId);
      const { linhas, total } = await compras.listar({
        companyId: empresa.id,
        visivelPara: empresa.role === "admin" ? null : ator.id,
        userId,
        gameId,
        limit,
        offset,
      });
      return { data: linhas.map(formatarCompra), page, limit, total };
    },

    // GET /purchases/:id
    async ver(ator, empresa, id) {
      const compra = await buscarCompra(empresa, id);
      exigirPodeVer(ator, empresa, compra, "Só quem comprou, o dono do jogo ou um admin vê esta compra.");
      return formatarCompra(compra);
    },
  };
}
