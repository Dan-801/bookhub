import "server-only";

// Cliente HTTP da API da STAYVILE (apps/api). Roda APENAS no servidor do Next.
//
// Por quê?
//  1. Servidor chamando servidor: não há CORS no caminho (CORS é regra do navegador).
//  2. O token fica num cookie HttpOnly do Next (lib/session.ts), que o JavaScript
//     do navegador não lê. Aqui ele vai para a API em Authorization: Bearer.
//  3. Um lugar só para montar a URL, mandar JSON e transformar erro em ApiError.

const API_URL = process.env.API_URL ?? "http://localhost:3000";

// Um problema de validação de um campo: { field: "rental_price", message: "..." }.
export type Detalhe = { field: string; message: string };

// Erro padronizado. A API sempre responde { error: { code, message, details } }.
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Detalhe[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Opcoes = Omit<RequestInit, "body"> & {
  token?: string;
  body?: unknown; // objeto JS; vira JSON aqui
};

export async function apiFetch<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const { token, body, headers, ...resto } = opcoes;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${caminho}`, {
      ...resto,
      cache: "no-store", // dados da loja mudam a cada ação: sempre buscar de novo
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    // Backend desligado, porta errada ou API_URL errada: o fetch nem recebeu resposta.
    throw new ApiError(503, "API_OFFLINE", "Não consegui falar com a API. O backend está rodando na porta 3000?");
  }

  if (res.status === 204) return undefined as T;

  // 400, 404, 500 NÃO caem no catch de cima: o fetch resolveu. Por isso o res.ok.
  const corpo = await res.json().catch(() => null);
  if (!res.ok) {
    const erro = corpo?.error ?? {};
    throw new ApiError(res.status, erro.code ?? "ERRO", erro.message ?? `A API respondeu ${res.status}.`, erro.details ?? []);
  }
  return corpo as T;
}

// Monta a query string sem os filtros vazios: { search: "x", page: 1 } -> "?search=x&page=1".
export function consulta(filtros: Record<string, string | number | null | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [nome, valor] of Object.entries(filtros)) {
    if (valor !== undefined && valor !== null && valor !== "") params.set(nome, String(valor));
  }
  const texto = params.toString();
  return texto ? `?${texto}` : "";
}
