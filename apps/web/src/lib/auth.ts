import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { apiFetch, ApiError } from "./api";
import { mensagemDoErro } from "./erros";
import { getToken } from "./session";
import type { Conta } from "./types";

// Quem está logado (GET /users/me), conferido na API a cada página.
// cache(): o layout e a página pedem uma vez só por requisição.
//
// - sem cookie ou sessão vencida (401): volta para o login;
// - API fora do ar: devolve o erro, para a página mostrar o aviso em vez de quebrar.
export const getConta = cache(async (): Promise<{ conta: Conta; erro: null } | { conta: null; erro: string }> => {
  const token = await getToken();
  if (!token) redirect("/login");

  let expirou = false;
  try {
    return { conta: await apiFetch<Conta>("/users/me", { token }), erro: null };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      expirou = true;
    } else {
      return { conta: null, erro: mensagemDoErro(err) };
    }
  }
  // redirect() lança uma exceção especial: fica fora do try/catch.
  if (expirou) redirect("/login?expirou=1");
  throw new Error("inalcançável");
});
