import "server-only";
import { cookies } from "next/headers";

// O token de sessão que a API devolve no login fica num cookie do próprio Next.
export const TOKEN_COOKIE = "stayvile_token";

// A sessão da API dura 3 horas (ADR 0004). O cookie acompanha.
const TRES_HORAS = 3 * 60 * 60;

export async function getToken() {
  return (await cookies()).get(TOKEN_COOKIE)?.value;
}

// Só pode ser chamado em Server Actions ou Route Handlers.
export async function setToken(token: string) {
  (await cookies()).set(TOKEN_COOKIE, token, {
    httpOnly: true, // o JavaScript do navegador não lê: protege contra XSS
    sameSite: "lax", // outro site não dispara um POST com o cookie junto
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TRES_HORAS,
  });
}

export async function clearToken() {
  (await cookies()).delete(TOKEN_COOKIE);
}
