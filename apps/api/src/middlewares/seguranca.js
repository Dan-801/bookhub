// Cabeçalhos de segurança em todas as respostas (da API e do site).
//
// Content-Security-Policy: a página só carrega scripts, estilos e chamadas do próprio
// endereço. Mesmo que um nome de jogo trouxesse um <script>, o navegador não rodaria.
// As capas vêm do RAWG (media.rawg.io); as enviadas pelo dono ficarão em /uploads.
export const POLITICA_DE_CONTEUDO = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' https://media.rawg.io",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function cabecalhosDeSeguranca(req, res, next) {
  res.set({
    "Content-Security-Policy": POLITICA_DE_CONTEUDO,
    "X-Content-Type-Options": "nosniff", // o navegador não "adivinha" o tipo do arquivo
    "Referrer-Policy": "same-origin",
    "X-Frame-Options": "DENY", // para navegadores antigos, o mesmo que frame-ancestors
  });
  next();
}
