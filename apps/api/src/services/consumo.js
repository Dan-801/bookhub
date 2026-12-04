// Regras comuns a alugar e comprar (docs/api/rotas.md, "Regras dos aluguéis" e
// "Regras das compras"), na ordem das respostas: 403 (para quem é o pedido),
// 404 (jogo e pessoa da empresa ativa), 403 USER_SUSPENDED.
//
// Os 409 de cada operação (não oferecido, dono, já comprou, já aluga) ficam no
// service dela, porque mudam entre aluguel e compra.

import { naoEncontrado, semPermissao, conflito } from "../errors/app-error.js";

// "cliente" é quem vai alugar ou comprar: quem está logado, ou o user_id que um
// admin da empresa informou.
export async function prepararConsumo(repositorios, ator, empresa, { gameId, userId }) {
  const clienteId = userId ?? ator.id;
  if (clienteId !== ator.id && empresa.role !== "admin") {
    throw semPermissao("Só um admin da empresa registra para outra pessoa. Envie só o game_id.");
  }

  const jogo = await repositorios.jogos.buscar(empresa.id, gameId);
  if (!jogo) {
    throw naoEncontrado("Jogo não encontrado.");
  }
  const cliente = await repositorios.membros.buscar(empresa.id, clienteId);
  if (!cliente) {
    throw naoEncontrado("Usuário não encontrado nesta empresa.");
  }
  if (cliente.is_suspended) {
    throw semPermissao(
      "Usuário suspenso por pagamento em atraso nesta empresa. Pague o mês ou devolva o jogo para voltar a alugar e comprar.",
      "USER_SUSPENDED"
    );
  }
  return { jogo, clienteId };
}

export function exigirNaoSerDono(jogo, clienteId) {
  if (jogo.owner_id === clienteId) {
    throw conflito("OWN_GAME", "O dono não aluga nem compra o próprio jogo.");
  }
}

export function jaComprado() {
  return conflito("GAME_ALREADY_OWNED", "Esse jogo já é seu: foi comprado.");
}

// Quem pode ver um aluguel ou uma compra: quem alugou/comprou, o dono do jogo ou um admin.
export function exigirPodeVer(ator, empresa, registro, mensagem) {
  if (registro.user_id !== ator.id && registro.owner_id !== ator.id && empresa.role !== "admin") {
    throw semPermissao(mensagem);
  }
}

// Filtro user_id nas listas: membro só pode pedir o próprio.
export function exigirFiltroProprio(ator, empresa, userId) {
  if (userId && userId !== ator.id && empresa.role !== "admin") {
    throw semPermissao("Só um admin da empresa filtra pelos registros de outra pessoa.");
  }
}
