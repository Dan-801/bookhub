import { NextResponse, type NextRequest } from "next/server";

// Proxy (o antigo "middleware") roda ANTES da página renderizar.
// Aqui é só uma checagem otimista: existe o cookie do token?
// Quem valida de verdade é a API (GET /users/me no layout da loja, em lib/auth.ts).

const TOKEN_COOKIE = "stayvile_token";

export function proxy(request: NextRequest) {
  const temToken = Boolean(request.cookies.get(TOKEN_COOKIE)?.value);
  const { pathname } = request.nextUrl;

  // "/" leva para a vitrine (logado) ou para a entrada.
  if (pathname === "/") {
    return NextResponse.redirect(new URL(temToken ? "/vitrine" : "/login", request.url));
  }
  if (!temToken && pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Todas as páginas, menos os arquivos do Next e as imagens.
  matcher: ["/((?!_next/|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
