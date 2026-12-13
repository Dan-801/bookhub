// Cabeçalhos de segurança em todas as respostas da API.
//
// A API só devolve JSON: o site é o frontend em Next.js (apps/web), em outro endereço.
// Por isso a Content-Security-Policy não libera nada ("default-src 'none'"): se alguém
// abrir uma resposta da API no navegador, ela não carrega script, estilo nem imagem.
export const POLITICA_DE_CONTEUDO = ["default-src 'none'", "frame-ancestors 'none'"].join("; ");

export function cabecalhosDeSeguranca(req, res, next) {
  res.set({
    "Content-Security-Policy": POLITICA_DE_CONTEUDO,
    "X-Content-Type-Options": "nosniff", // o navegador não "adivinha" o tipo do arquivo
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY", // para navegadores antigos, o mesmo que frame-ancestors
  });
  next();
}
