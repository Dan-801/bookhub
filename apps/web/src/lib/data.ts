import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { apiFetch, ApiError, consulta } from "./api";
import { mensagemDoErro } from "./erros";
import { getToken } from "./session";
import type { Aluguel, Compra, Empresa, Genero, Jogo, Lista, Membro, Pagina, Ranking, StatusAluguel } from "./types";

// ===========================================================================
// Leitura de dados para as páginas (Server Components).
//
// Cada página chama carregar(() => buscarAlgo()) e recebe { dados } ou { erro }:
// o erro vira texto na tela, nunca uma tela branca. Dois casos mudam de página:
//   401 (sessão vencida)          -> /login
//   403 NO_ACTIVE_COMPANY          -> /empresa (escolher a empresa)
// ===========================================================================

export type Carregado<T> = { dados: T; erro: null } | { dados: null; erro: string };

export async function carregar<T>(busca: () => Promise<T>): Promise<Carregado<T>> {
  let destino: string;
  try {
    return { dados: await busca(), erro: null };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err; // inesperado: vai para o error.tsx
    if (err.status === 401) destino = "/login?expirou=1";
    else if (err.code === "NO_ACTIVE_COMPANY") destino = "/empresa";
    else return { dados: null, erro: mensagemDoErro(err) };
  }
  redirect(destino);
}

async function get<T>(caminho: string): Promise<T> {
  return apiFetch<T>(caminho, { token: await getToken() });
}

// Junta todas as páginas de uma lista (100 por vez, o máximo da API).
async function todas<T>(caminho: string, filtros: Record<string, string | number>): Promise<T[]> {
  const itens: T[] = [];
  for (let page = 1; ; page++) {
    const pagina = await get<Pagina<T>>(caminho + consulta({ ...filtros, limit: 100, page }));
    itens.push(...pagina.data);
    if (pagina.data.length === 0 || itens.length >= pagina.total) return itens;
  }
}

// GET /companies: as empresas de quem está logado, com o papel em cada uma.
export const buscarEmpresas = cache(async () => (await get<Lista<Empresa>>("/companies")).data);

// GET /genres (pública): para o menu lateral e o filtro.
export const buscarGeneros = cache(async () => (await get<Lista<Genero>>("/genres")).data);

export type FiltrosVitrine = { search?: string; genre_id?: string; offer?: string; page?: string };
export const POR_PAGINA_VITRINE = 24;

// GET /games: a vitrine da empresa ativa. A query string da tela é a mesma que a API aceita.
export async function buscarJogos(filtros: FiltrosVitrine) {
  return get<Pagina<Jogo>>("/games" + consulta({ ...filtros, limit: POR_PAGINA_VITRINE }));
}

export async function buscarJogo(id: number) {
  return get<Jogo>(`/games/${id}`);
}

// GET /games/ranking: Top 10 da semana (mais comprados e mais alugados).
export async function buscarRanking() {
  return get<Ranking>("/games/ranking");
}

// O que a pessoa logada já alugou (em aberto) e comprou, para marcar os cartões.
// Vai para Client Components, então só tipos simples (listas, nada de Map/Set).
export type MinhaSituacao = {
  alugueisAbertos: [number, Aluguel][]; // [game_id, aluguel]
  comprados: number[]; // game_id
};

export async function buscarMinhaSituacao(usuarioId: number): Promise<MinhaSituacao> {
  const abertos: StatusAluguel[] = ["pending_payment", "active", "payment_overdue"];
  const [alugueis, compras] = await Promise.all([
    Promise.all(abertos.map((status) => todas<Aluguel>("/loans", { user_id: usuarioId, status }))),
    todas<Compra>("/purchases", { user_id: usuarioId }),
  ]);
  return {
    alugueisAbertos: alugueis.flat().map((a) => [a.game.id, a]),
    comprados: compras.map((c) => c.game.id),
  };
}

export const POR_PAGINA_LISTAS = 20;

export async function buscarAlugueis(filtros: { status?: string; page?: string }) {
  return get<Pagina<Aluguel>>("/loans" + consulta({ ...filtros, limit: POR_PAGINA_LISTAS }));
}

export async function buscarCompras(filtros: { page?: string }) {
  return get<Pagina<Compra>>("/purchases" + consulta({ ...filtros, limit: POR_PAGINA_LISTAS }));
}

export async function buscarMembros(filtros: { page?: string }) {
  return get<Pagina<Membro>>("/members" + consulta({ ...filtros, limit: 50 }));
}
