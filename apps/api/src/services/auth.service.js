// Login, logout, troca de empresa ativa e reconhecimento da sessão (ADR 0004 e 0009).

import { randomBytes, createHash } from "node:crypto";
import { naoAutenticado } from "../errors/app-error.js";
import { montarConta, exigirVinculo } from "./conta.js";

export const DURACAO_SESSAO_MS = 3 * 60 * 60 * 1000; // igual ao "INTERVAL 3 HOUR" do schema

// 32 bytes aleatórios em hexadecimal = 64 caracteres.
const FORMATO_TOKEN = /^[0-9a-f]{64}$/;

export function hashDoToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function criarAuthService({ repositorios, senha }) {
  const { usuarios, sessoes, empresas } = repositorios;

  return {
    // Devolve o token (vai para o cookie) e a conta com a empresa ativa. A mesma
    // resposta 401 serve para e-mail inexistente, senha errada e conta desativada.
    //
    // Empresa ativa: a do companyId, se veio. Sem companyId, quem participa de
    // uma empresa só entra direto nela; com várias (ou nenhuma), entra sem empresa
    // e escolhe depois em PUT /auth/company.
    async entrar({ email, password, companyId }) {
      const credenciais = await usuarios.buscarCredenciaisPorEmail(email);
      if (!credenciais) {
        await senha.gastarTempo(password);
        throw credenciaisInvalidas();
      }
      if (!(await senha.conferirSenha(password, credenciais.password_hash))) {
        throw credenciaisInvalidas();
      }

      // Só depois da senha certa: a resposta não revela nada a quem não sabe a senha.
      let empresaAtiva = null;
      if (companyId !== undefined) {
        empresaAtiva = (await exigirVinculo(repositorios, companyId, credenciais.id)).id;
      } else {
        const minhas = await empresas.listarDoUsuario(credenciais.id);
        if (minhas.length === 1) {
          empresaAtiva = minhas[0].id;
        }
      }

      const token = randomBytes(32).toString("hex");
      await sessoes.apagarVencidasDoUsuario(credenciais.id);
      await sessoes.criar({ userId: credenciais.id, companyId: empresaAtiva, tokenHash: hashDoToken(token) });

      return { token, conta: await montarConta(repositorios, credenciais.id, empresaAtiva) };
    },

    // PUT /auth/company: troca a empresa ativa sem sair da conta.
    async trocarEmpresa(ator, sessaoId, companyId) {
      await exigirVinculo(repositorios, companyId, ator.id);
      await sessoes.trocarEmpresa(sessaoId, companyId);
      return montarConta(repositorios, ator.id, companyId);
    },

    async sair(sessaoId) {
      await sessoes.apagar(sessaoId);
    },

    // { sessaoId, usuario: { id }, empresa: { id, role } | null } ou null.
    // Token em formato estranho nem vai ao banco.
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
