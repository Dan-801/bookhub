"use server";

// Server Actions da sessão: sair, trocar de empresa e criar empresa.
// Valem para a página /empresa e para a barra de cima da loja.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { executar } from "@/lib/acoes";
import { clearToken, getToken } from "@/lib/session";
import type { Conta, Empresa, Resultado } from "@/lib/types";

// POST /auth/logout apaga a sessão na API; depois, o cookie do Next.
export async function sairAction() {
  try {
    await apiFetch("/auth/logout", { method: "POST", token: await getToken() });
  } catch (err) {
    // Sessão que já tinha vencido (401) ou API fora: para a página, dá no mesmo.
    if (!(err instanceof ApiError)) throw err;
  }
  await clearToken();
  redirect("/login");
}

// PUT /auth/company: troca a empresa ativa da sessão.
export async function trocarEmpresaAction(companyId: number): Promise<Resultado> {
  const r = await executar(
    (token) => apiFetch<Conta>("/auth/company", { method: "PUT", token, body: { company_id: companyId } }),
    (conta) => `Empresa ativa: ${conta.active_company?.name}.`,
  );
  if (!r.ok) return r;
  redirect("/vitrine");
}

// POST /companies (quem cria vira admin) e já deixa a empresa nova ativa.
export async function criarEmpresaAction(_prev: Resultado | null, formData: FormData): Promise<Resultado> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { ok: false, mensagem: "Informe o nome da empresa.", campos: { name: "Obrigatório." } };

  const r = await executar(async (token) => {
    const empresa = await apiFetch<Empresa>("/companies", { method: "POST", token, body: { name } });
    await apiFetch("/auth/company", { method: "PUT", token, body: { company_id: empresa.id } });
    return empresa;
  }, "Empresa criada.");
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect("/vitrine");
}
