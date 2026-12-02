// Erro "esperado" da API: um caso previsto nas rotas (docs/api/rotas.md),
// com status HTTP, código e mensagem para quem chamou.
//
// Qualquer outro erro (bug, banco fora do ar) vira 500 no middleware de erro,
// sem mostrar detalhes internos.

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details; // só nos erros de validação (400)
  }
}

export function erroDeValidacao(details, message = "Dados inválidos.") {
  return new AppError(400, "VALIDATION_ERROR", message, details);
}

export function naoEncontrado(message = "Registro não encontrado.") {
  return new AppError(404, "NOT_FOUND", message);
}
