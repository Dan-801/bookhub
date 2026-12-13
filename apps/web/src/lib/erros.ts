import { ApiError } from "./api";
import { NOMES_DOS_CAMPOS } from "./regras";

// Texto para a tela a partir de um erro da API (ou de um erro inesperado).
export function mensagemDoErro(err: unknown): string {
  if (!(err instanceof ApiError)) return "Erro inesperado. Tente de novo.";
  if (err.details.length === 0) return err.message;
  const detalhes = err.details.map((d) => `${NOMES_DOS_CAMPOS[d.field] ?? d.field}: ${d.message}`);
  return `${err.message} ${detalhes.join(" ")}`;
}

// Erros de validação (400) por campo, para o formulário mostrar junto do campo certo.
export function camposDoErro(err: unknown): Record<string, string> | undefined {
  if (!(err instanceof ApiError) || err.details.length === 0) return undefined;
  return Object.fromEntries(err.details.map((d) => [d.field, d.message]));
}
