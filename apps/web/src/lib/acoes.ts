import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError } from "./api";
import { camposDoErro, mensagemDoErro } from "./erros";
import { getToken } from "./session";
import type { Resultado } from "./types";

// Base de todas as Server Actions de escrita:
//  - chama a API com o token da sessão;
//  - deu certo: revalidatePath recarrega as páginas (a lista não se atualiza sozinha);
//  - erro da API: devolve a mensagem (e os campos, no 400) para mostrar na tela;
//  - sessão vencida (401): volta para o login; sem empresa ativa: para /empresa.
export async function executar<T>(
  chamada: (token: string | undefined) => Promise<T>,
  sucesso: string | ((resposta: T) => string),
): Promise<Resultado & { resposta?: T }> {
  let destino: string;
  try {
    const resposta = await chamada(await getToken());
    revalidatePath("/", "layout");
    return { ok: true, mensagem: typeof sucesso === "function" ? sucesso(resposta) : sucesso, resposta };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) destino = "/login?expirou=1";
    else if (err instanceof ApiError && err.code === "NO_ACTIVE_COMPANY") destino = "/empresa";
    else return { ok: false, mensagem: mensagemDoErro(err), campos: camposDoErro(err) };
  }
  redirect(destino);
}
