// Junta os repositórios e oferece a transação.
//
// Os services recebem este objeto em vez de falar com o banco direto. Nos testes,
// ele é trocado por uma versão em memória com os mesmos métodos.

import { criarUsuariosRepository } from "./usuarios.repository.js";
import { criarSessoesRepository } from "./sessoes.repository.js";
import { criarEmpresasRepository } from "./empresas.repository.js";
import { criarMembrosRepository } from "./membros.repository.js";
import { criarJogosRepository } from "./jogos.repository.js";
import { criarGenerosRepository } from "./generos.repository.js";
import { criarAlugueisRepository } from "./alugueis.repository.js";
import { criarComprasRepository } from "./compras.repository.js";

function montar(db) {
  return {
    usuarios: criarUsuariosRepository(db),
    sessoes: criarSessoesRepository(db),
    empresas: criarEmpresasRepository(db),
    membros: criarMembrosRepository(db),
    jogos: criarJogosRepository(db),
    generos: criarGenerosRepository(db),
    alugueis: criarAlugueisRepository(db),
    compras: criarComprasRepository(db),
  };
}

const TENTATIVAS_NO_DEADLOCK = 3;

async function umaTransacao(pool, fn) {
  const conexao = await pool.getConnection();
  try {
    await conexao.beginTransaction();
    const resultado = await fn(montar(conexao));
    await conexao.commit();
    return resultado;
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  } finally {
    conexao.release();
  }
}

export function criarRepositorios(pool) {
  return {
    ...montar(pool),

    // Roda fn numa transação: ou tudo é gravado, ou nada. fn recebe os mesmos
    // repositórios, presos à conexão da transação.
    //
    // Deadlock (ER_LOCK_DEADLOCK): duas transações esperando uma pela outra, por
    // exemplo dois anúncios ao mesmo tempo gravando os mesmos gêneros. O MySQL
    // desfaz uma delas, e a recomendação dele é rodar de novo. Como o rollback não
    // deixa nada gravado, repetir fn é seguro. Até 3 tentativas.
    async emTransacao(fn) {
      for (let tentativa = 1; ; tentativa++) {
        try {
          return await umaTransacao(pool, fn);
        } catch (erro) {
          if (erro?.code !== "ER_LOCK_DEADLOCK" || tentativa >= TENTATIVAS_NO_DEADLOCK) {
            throw erro;
          }
        }
      }
    },
  };
}
