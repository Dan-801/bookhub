"use server";

// ===========================================================================
// Server Actions de escrita da loja. Cada uma chama uma rota da API e devolve
// { ok, mensagem, campos? } para a tela. O executar() (lib/acoes.ts) cuida do
// token, do revalidatePath e dos erros.
// ===========================================================================

import { redirect } from "next/navigation";
import { apiFetch, consulta } from "@/lib/api";
import { executar } from "@/lib/acoes";
import { mensagemDoErro } from "@/lib/erros";
import { getToken } from "@/lib/session";
import type { BuscaRawg, Jogo, Membro, Pagamento, Lista, Resultado } from "@/lib/types";

// ---------- Vitrine: alugar, comprar, devolver ----------

// POST /loans { game_id }: inscrição no aluguel. Começa quando o dono registra o 1º mês.
export async function alugarAction(gameId: number, nome: string): Promise<Resultado> {
  return executar(
    (token) => apiFetch("/loans", { method: "POST", token, body: { game_id: gameId } }),
    `Inscrição feita em ${nome}. O aluguel começa quando o dono registrar o 1º pagamento.`,
  );
}

// POST /purchases { game_id }. Se havia aluguel aberto do jogo, a API o encerra.
export async function comprarAction(gameId: number, nome: string): Promise<Resultado> {
  return executar(
    (token) => apiFetch("/purchases", { method: "POST", token, body: { game_id: gameId } }),
    `${nome} agora é seu.`,
  );
}

// POST /loans/:id/return: devolve (ou cancela a inscrição ainda não paga).
export async function devolverAction(loanId: number, mensagem: string): Promise<Resultado> {
  return executar((token) => apiFetch(`/loans/${loanId}/return`, { method: "POST", token }), mensagem);
}

// ---------- Aluguéis: pagamentos ----------

// POST /loans/:id/payments: o dono do jogo (ou um admin) registra o próximo mês.
export async function pagarAction(loanId: number, mensagem: string): Promise<Resultado> {
  return executar((token) => apiFetch(`/loans/${loanId}/payments`, { method: "POST", token }), mensagem);
}

// GET /loans/:id/payments: só leitura, para abrir a lista de meses pagos.
export async function pagamentosAction(loanId: number) {
  try {
    const { data } = await apiFetch<Lista<Pagamento>>(`/loans/${loanId}/payments`, { token: await getToken() });
    return { ok: true as const, pagamentos: data };
  } catch (err) {
    return { ok: false as const, mensagem: mensagemDoErro(err) };
  }
}

// ---------- Anúncios (admin) ----------

// GET /rawg/games?search=&page=: a busca passa pela API, que guarda a chave do RAWG.
export async function buscarNoRawgAction(search: string, page: number) {
  try {
    const dados = await apiFetch<BuscaRawg>("/rawg/games" + consulta({ search, page }), { token: await getToken() });
    return { ok: true as const, dados };
  } catch (err) {
    return { ok: false as const, mensagem: mensagemDoErro(err) };
  }
}

export type DadosAnuncio = {
  rawg_id: number;
  rental_price: number | null;
  sale_price: number | null;
  description: string; // vazio = usa a do RAWG
};

// POST /games: anuncia e abre a ficha do jogo.
export async function anunciarAction(dados: DadosAnuncio): Promise<Resultado> {
  const r = await executar(
    (token) =>
      apiFetch<Jogo>("/games", {
        method: "POST",
        token,
        body: { ...dados, description: dados.description.trim() || null },
      }),
    (jogo) => `${jogo.name} anunciado na vitrine.`,
  );
  if (!r.ok || !r.resposta) return r;
  redirect(`/vitrine/${r.resposta.id}?anunciado=1`);
}

// PATCH /games/:id: preços e descrição (dono do anúncio ou admin).
export async function editarAnuncioAction(
  gameId: number,
  dados: { rental_price: number | null; sale_price: number | null; description: string },
): Promise<Resultado> {
  return executar(
    (token) =>
      apiFetch<Jogo>(`/games/${gameId}`, {
        method: "PATCH",
        token,
        body: { ...dados, description: dados.description.trim() || null },
      }),
    "Anúncio atualizado.",
  );
}

// DELETE /games/:id: retira o anúncio (some da vitrine; o histórico fica).
export async function retirarAction(gameId: number, nome: string): Promise<Resultado> {
  const r = await executar(
    (token) => apiFetch(`/games/${gameId}`, { method: "DELETE", token }),
    `Anúncio de ${nome} retirado.`,
  );
  if (!r.ok) return r;
  redirect("/vitrine");
}

// ---------- Membros (admin) ----------

// POST /members { email, role }: a pessoa já precisa ter conta.
export async function adicionarMembroAction(_prev: Resultado | null, formData: FormData): Promise<Resultado> {
  const email = String(formData.get("email") ?? "").trim();
  const role = formData.get("role") === "admin" ? "admin" : "member";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, mensagem: "Informe o e-mail da conta.", campos: { email: "E-mail inválido." } };
  }
  return executar(
    (token) => apiFetch<Membro>("/members", { method: "POST", token, body: { email, role } }),
    (membro) => `${membro.name} agora participa da empresa.`,
  );
}

// PATCH /members/:user_id { role }
export async function mudarPapelAction(userId: number, role: "admin" | "member", nome: string): Promise<Resultado> {
  return executar(
    (token) => apiFetch(`/members/${userId}`, { method: "PATCH", token, body: { role } }),
    `${nome} agora é ${role === "admin" ? "admin" : "membro"}.`,
  );
}

// DELETE /members/:user_id. Se for a própria pessoa, ela sai da empresa ativa e escolhe outra.
export async function removerMembroAction(userId: number, nome: string, souEu: boolean): Promise<Resultado> {
  const r = await executar(
    (token) => apiFetch(`/members/${userId}`, { method: "DELETE", token }),
    souEu ? "Você saiu da empresa." : `${nome} não participa mais da empresa.`,
  );
  if (r.ok && souEu) redirect("/empresa");
  return r;
}
