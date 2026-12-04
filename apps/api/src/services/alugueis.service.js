// Regras de negócio dos aluguéis (assinatura mensal, ADR 0005; docs/api/rotas.md,
// seção "Aluguéis"). Tudo dentro da empresa ativa: aluguel de outra empresa responde 404.

import { naoEncontrado, semPermissao, conflito } from "../errors/app-error.js";
import { formatarAluguel, formatarPagamento } from "../models/aluguel.model.js";
import { prepararConsumo, exigirNaoSerDono, jaComprado, exigirPodeVer, exigirFiltroProprio } from "./consumo.js";

export function criarAlugueisService({ repositorios }) {
  const { alugueis, compras } = repositorios;

  async function buscarAluguel(empresa, id) {
    const aluguel = await alugueis.buscar(empresa.id, id);
    if (!aluguel) {
      throw naoEncontrado("Aluguel não encontrado.");
    }
    return aluguel;
  }

  function encerrado() {
    return conflito("LOAN_CLOSED", "O aluguel já foi encerrado (devolvido, cancelado ou convertido em compra).");
  }

  return {
    // POST /loans. Nasce pending_payment; a mensalidade é a do jogo hoje.
    async inscrever(ator, empresa, pedido) {
      const { jogo, clienteId } = await prepararConsumo(repositorios, ator, empresa, pedido);

      if (jogo.rental_price === null) {
        throw conflito("RENTAL_NOT_OFFERED", "Esse jogo não é oferecido para aluguel.");
      }
      exigirNaoSerDono(jogo, clienteId);
      if (await compras.jaComprou(empresa.id, clienteId, jogo.id)) {
        throw jaComprado();
      }
      if (await alugueis.temAbertoDoJogo(empresa.id, clienteId, jogo.id)) {
        throw jaAlugado();
      }

      let id;
      try {
        id = await alugueis.inserir({
          companyId: empresa.id,
          userId: clienteId,
          gameId: jogo.id,
          rentalPrice: jogo.rental_price,
        });
      } catch (erro) {
        // Duas inscrições ao mesmo tempo: o UNIQUE (user_id, game_id, open_flag) barra a segunda.
        if (erro?.code === "ER_DUP_ENTRY") {
          throw jaAlugado();
        }
        throw erro;
      }
      return formatarAluguel(await buscarAluguel(empresa, id));
    },

    // GET /loans. O membro vê os que alugou e os dos jogos que anuncia; o admin, todos.
    async listar(ator, empresa, { status, userId, gameId, page, limit, offset }) {
      exigirFiltroProprio(ator, empresa, userId);
      const { linhas, total } = await alugueis.listar({
        companyId: empresa.id,
        visivelPara: empresa.role === "admin" ? null : ator.id,
        status,
        userId,
        gameId,
        limit,
        offset,
      });
      return { data: linhas.map(formatarAluguel), page, limit, total };
    },

    // GET /loans/:id
    async ver(ator, empresa, id) {
      const aluguel = await buscarAluguel(empresa, id);
      exigirPodeVer(ator, empresa, aluguel, "Só quem alugou, o dono do jogo ou um admin vê este aluguel.");
      return formatarAluguel(aluguel);
    },

    // POST /loans/:id/payments. Registra o próximo mês; no máximo um mês adiantado.
    async pagar(ator, empresa, id) {
      const aluguel = await buscarAluguel(empresa, id);
      if (aluguel.user_id === ator.id) {
        throw semPermissao("Quem alugou não marca o próprio pagamento: quem registra é o dono do jogo ou um admin.");
      }
      if (aluguel.owner_id !== ator.id && empresa.role !== "admin") {
        throw semPermissao("Só o dono do jogo ou um admin da empresa registra o pagamento.");
      }

      const pagamentoId = await repositorios.emTransacao(async (tx) => {
        // A linha travada faz dois pagamentos simultâneos esperarem um pelo outro.
        const travado = await tx.alugueis.travar(empresa.id, id);
        if (travado.returned_at) {
          throw encerrado();
        }
        const ultimo = await tx.alugueis.ultimoPagamento(id);
        if (ultimo?.ainda_nao_comecou) {
          throw conflito(
            "ALREADY_PAID_AHEAD",
            "Já há um mês pago que ainda não começou. Dá para pagar no máximo um mês adiantado."
          );
        }
        return tx.alugueis.inserirPagamento({
          companyId: empresa.id,
          loanId: id,
          periodNumber: (ultimo?.period_number ?? 0) + 1,
          // 1º mês começa agora; os seguintes, no vencimento do anterior (mesmo pago atrasado).
          periodStart: ultimo?.period_end ?? null,
          amount: travado.rental_price,
          markedBy: ator.id,
        });
      });

      return {
        payment: formatarPagamento(await alugueis.buscarPagamento(pagamentoId)),
        loan: formatarAluguel(await buscarAluguel(empresa, id)),
      };
    },

    // GET /loans/:id/payments
    async pagamentos(ator, empresa, id) {
      const aluguel = await buscarAluguel(empresa, id);
      exigirPodeVer(ator, empresa, aluguel, "Só quem alugou, o dono do jogo ou um admin vê os pagamentos.");
      return { data: (await alugueis.listarPagamentos(id)).map(formatarPagamento) };
    },

    // POST /loans/:id/return. Devolve, ou cancela uma inscrição não paga.
    async devolver(ator, empresa, id) {
      const aluguel = await buscarAluguel(empresa, id);
      if (aluguel.user_id !== ator.id && empresa.role !== "admin") {
        throw semPermissao("Só quem alugou ou um admin da empresa devolve o jogo.");
      }
      if (!(await alugueis.encerrar(empresa.id, id))) {
        throw encerrado();
      }
      return formatarAluguel(await buscarAluguel(empresa, id));
    },
  };
}

function jaAlugado() {
  return conflito("GAME_ALREADY_LOANED", "Já existe um aluguel em aberto desse jogo para esse usuário.");
}
