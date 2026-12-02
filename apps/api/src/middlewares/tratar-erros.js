// Middleware de erro central: toda resposta de erro sai daqui, no formato
// definido em docs/api/rotas.md ("Formato de erro"):
//
//   { "error": { "code": "...", "message": "...", "details": [...] } }
//
// O Express 5 encaminha para cá também os erros de funções async.

import { AppError } from "../errors/app-error.js";

// O Express reconhece o middleware de erro pelos 4 parâmetros: o "next" precisa ficar,
// mesmo sem uso.
export function tratarErros(err, req, res, next) {
  if (err instanceof AppError) {
    return responder(res, err.status, err.code, err.message, err.details);
  }

  // Erros do leitor de JSON do Express (corpo malformado ou grande demais).
  if (err.type === "entity.parse.failed") {
    return responder(res, 400, "VALIDATION_ERROR", "O corpo da requisição não é um JSON válido.");
  }
  if (err.type === "entity.too.large") {
    return responder(res, 400, "VALIDATION_ERROR", "O corpo da requisição é grande demais.");
  }

  // Erro inesperado: registra no log do servidor e não mostra detalhes para quem chamou.
  console.error(err);
  return responder(res, 500, "INTERNAL_ERROR", "Erro inesperado no servidor.");
}

function responder(res, status, code, message, details) {
  const error = { code, message };
  if (details !== undefined) {
    error.details = details;
  }
  return res.status(status).json({ error });
}
