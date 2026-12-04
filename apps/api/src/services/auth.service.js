// Login, logout e reconhecimento da sessão (ADR 0004).

import { randomBytes, createHash, randomUUID } from "node:crypto";
import { naoAutenticado } from "../errors/app-error.js";
import { formatarUsuario } from "../models/usuario.model.js";

export const DURACAO_SESSAO_MS = 3 * 60 * 60 * 1000; // igual ao "INTERVAL 3 HOUR" do schema

// 32 bytes aleatórios em hexadecimal = 64 caracteres.
const FORMATO_TOKEN = /^[0-9a-f]{64}$/;

export function hashDoToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function criarAuthService({ repositorios, senha }) {
  const { usuarios, sessoes } = repositorios;

  return {
    // Devolve o token (vai para o cookie) e o usuário. A mesma resposta 401 serve
    // para e-mail inexistente, senha errada e conta desativada.
    async entrar({ email, password }) {
      const credenciais = await usuarios.buscarCredenciaisPorEmail(email);
      if (!credenciais) {
        await senha.gastarTempo(password);
        throw credenciaisInvalidas();
      }
      if (!(await senha.conferirSenha(password, credenciais.password_hash))) {
        throw credenciaisInvalidas();
      }

      const token = randomBytes(32).toString("hex");
      await sessoes.apagarVencidasDoUsuario(credenciais.id);
      await sessoes.criar({ id: randomUUID(), userId: credenciais.id, tokenHash: hashDoToken(token) });

      const usuario = await usuarios.buscarPorId(credenciais.id);
      return { token, usuario: formatarUsuario(usuario) };
    },

    async sair(sessaoId) {
      await sessoes.apagar(sessaoId);
    },

    // { sessaoId, usuario: { id, role } } ou null. Token em formato estranho nem vai ao banco.
    async reconhecer(token) {
      if (typeof token !== "string" || !FORMATO_TOKEN.test(token)) {
        return null;
      }
      return sessoes.buscarValidaPorTokenHash(hashDoToken(token));
    },
  };
}

function credenciaisInvalidas() {
  return naoAutenticado("E-mail ou senha errados.", "INVALID_CREDENTIALS");
}
