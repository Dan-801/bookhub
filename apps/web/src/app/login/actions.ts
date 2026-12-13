"use server";

import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { camposDoErro, mensagemDoErro } from "@/lib/erros";
import { setToken } from "@/lib/session";
import type { LoginResposta } from "@/lib/types";

// Estado que o formulário recebe de volta (useActionState).
export type EstadoEntrada = { erro?: string; campos?: Record<string, string>; email?: string };

function texto(formData: FormData, campo: string) {
  const valor = formData.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

// POST /auth/login. Sem company_id: quem participa de uma empresa só entra direto
// nela; com várias (ou nenhuma), escolhe na página /empresa.
async function entrar(email: string, password: string): Promise<string> {
  const conta = await apiFetch<LoginResposta>("/auth/login", { method: "POST", body: { email, password } });
  // O token vai para um cookie HttpOnly (nunca para o localStorage).
  await setToken(conta.token);
  return conta.active_company ? "/vitrine" : "/empresa";
}

export async function entrarAction(_prev: EstadoEntrada, formData: FormData): Promise<EstadoEntrada> {
  const email = texto(formData, "email");
  const password = String(formData.get("password") ?? ""); // senha sem trim
  if (!email || !password) return { erro: "Informe o e-mail e a senha.", email };

  let destino: string;
  try {
    destino = await entrar(email, password);
  } catch (err) {
    return { erro: mensagemDoErro(err), email };
  }
  // redirect() lança uma exceção especial: fica FORA do try/catch.
  redirect(destino);
}

// POST /users e, em seguida, o login com a conta nova.
export async function cadastrarAction(_prev: EstadoEntrada, formData: FormData): Promise<EstadoEntrada> {
  const name = texto(formData, "name");
  const email = texto(formData, "email");
  const password = String(formData.get("password") ?? "");

  const campos: Record<string, string> = {};
  if (!name) campos.name = "Informe o seu nome.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) campos.email = "Informe um e-mail válido.";
  if (password.length < 8) campos.password = "A senha precisa ter pelo menos 8 caracteres.";
  if (Object.keys(campos).length > 0) return { erro: "Confira os campos destacados.", campos, email };

  let destino: string;
  try {
    await apiFetch("/users", { method: "POST", body: { name, email, password } });
    destino = await entrar(email, password);
  } catch (err) {
    return { erro: mensagemDoErro(err), campos: camposDoErro(err), email };
  }
  redirect(destino);
}
