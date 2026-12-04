// Hash de senha com scrypt, que já vem no Node (ADR 0007).
//
// O scrypt é lento e gasta memória de propósito: quem roubar a tabela users
// leva muito tempo para testar cada senha. O "sal" aleatório faz duas senhas
// iguais virarem hashes diferentes.
//
// Formato gravado em users.password_hash (cabe com folga em VARCHAR(255)):
//   scrypt$<N>$<r>$<p>$<sal em base64>$<hash em base64>
// Os parâmetros vão junto, para que dê para aumentar o custo no futuro sem
// invalidar as senhas antigas.

import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

// Uma das combinações mínimas recomendadas pela OWASP: 32 MiB de memória e
// cerca de 200 ms por hash. Os testes passam um custo menor, só para rodar rápido.
export const CUSTO_PADRAO = { N: 2 ** 15, r: 8, p: 3 };
const TAMANHO_SAL = 16;
const TAMANHO_HASH = 64;

function calcular(senha, sal, tamanho, { N, r, p }) {
  // maxmem: o dobro do que o scrypt usa, para o Node não recusar.
  return scryptAsync(senha, sal, tamanho, { N, r, p, maxmem: 128 * N * r * 2 });
}

export function criarSenhaService({ custo = CUSTO_PADRAO } = {}) {
  // Usado quando não há hash para comparar (e-mail inexistente): gasta o mesmo
  // tempo de uma conferência de verdade, para que a demora da resposta não
  // revele quais e-mails têm conta.
  async function gastarTempo(senha) {
    await calcular(senha, randomBytes(TAMANHO_SAL), TAMANHO_HASH, custo);
  }

  return {
    async gerarHash(senha) {
      const sal = randomBytes(TAMANHO_SAL);
      const hash = await calcular(senha, sal, TAMANHO_HASH, custo);
      return ["scrypt", custo.N, custo.r, custo.p, sal.toString("base64"), hash.toString("base64")].join("$");
    },

    // Devolve true ou false, nunca lança: um hash em formato desconhecido (como os
    // marcadores "seed-sem-login" do seed.sql) só não confere.
    async conferirSenha(senha, hashGravado) {
      const partes = typeof hashGravado === "string" ? hashGravado.split("$") : [];
      if (partes.length !== 6 || partes[0] !== "scrypt") {
        await gastarTempo(senha);
        return false;
      }

      const [, N, r, p, salB64, hashB64] = partes;
      const esperado = Buffer.from(hashB64, "base64");
      try {
        const calculado = await calcular(senha, Buffer.from(salB64, "base64"), esperado.length, {
          N: Number(N),
          r: Number(r),
          p: Number(p),
        });
        // Compara em tempo constante, para não dar pista de quantos bytes acertou.
        return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
      } catch {
        return false;
      }
    },

    gastarTempo,
  };
}
