// Peças usadas por mais de um service: a conta com a empresa ativa e a checagem
// de vínculo com uma empresa (ADR 0009).

import { naoEncontrado, semPermissao } from "../errors/app-error.js";
import { formatarConta } from "../models/usuario.model.js";

// Conta + empresa ativa, no formato de GET /users/me.
export async function montarConta({ usuarios, empresas }, userId, companyId) {
  const usuario = await usuarios.buscarPorId(userId);
  if (!usuario) {
    throw naoEncontrado("Usuário não encontrado.");
  }
  const vinculo = companyId ? await empresas.buscarVinculo(companyId, userId) : null;
  return formatarConta(usuario, vinculo);
}

// Login e troca de empresa: a pessoa precisa participar da empresa.
// Empresa inexistente, desativada ou de que a pessoa saiu dão a mesma resposta,
// para não revelar quais empresas existem.
export async function exigirVinculo({ empresas }, companyId, userId) {
  const vinculo = await empresas.buscarVinculo(companyId, userId);
  if (!vinculo) {
    throw semPermissao("Você não participa desta empresa.", "NOT_A_MEMBER");
  }
  return vinculo;
}
