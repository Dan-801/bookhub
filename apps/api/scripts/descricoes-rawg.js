// Preenche a descrição dos jogos que estão sem (os do seed e os anunciados antes da
// migração 001), buscando a ficha de cada um no RAWG.
//
// Uso (na pasta apps/api, com o .env da raiz apontando para o banco certo):
//   npm run descricoes
//
// Só mexe em jogos com description NULL: rodar de novo não muda nada do que já tem.
// Cada rawg_id é buscado uma vez só, mesmo que o jogo esteja anunciado em várias empresas.

import { carregarConfig } from "../src/config/env.js";
import { criarPool } from "../src/config/database.js";
import { criarRawgClient } from "../src/clients/rawg.client.js";

const config = carregarConfig();
if (!config.rawg.apiKey) {
  console.error("RAWG_API_KEY vazia no .env: sem ela não dá para buscar as descrições.");
  process.exit(1);
}

const db = criarPool(config.db);
const rawg = criarRawgClient({ apiKey: config.rawg.apiKey });

try {
  const [linhas] = await db.query("SELECT DISTINCT rawg_id FROM games WHERE description IS NULL ORDER BY rawg_id");
  console.log(`Banco ${config.db.database} em ${config.db.host}: ${linhas.length} jogo(s) do RAWG sem descrição.`);

  let preenchidos = 0;
  for (const { rawg_id: rawgId } of linhas) {
    try {
      const ficha = await rawg.buscarJogo(rawgId);
      if (!ficha?.description) {
        console.warn(`rawg_id ${rawgId}: o RAWG não tem descrição.`);
        continue;
      }
      const [resultado] = await db.query("UPDATE games SET description = ? WHERE rawg_id = ? AND description IS NULL", [
        ficha.description,
        rawgId,
      ]);
      preenchidos += resultado.affectedRows;
      console.log(`rawg_id ${rawgId} (${ficha.name}): ${resultado.affectedRows} anúncio(s) atualizado(s).`);
    } catch (erro) {
      console.warn(`rawg_id ${rawgId}: não consegui buscar (${erro.code || erro.message}).`);
    }
  }
  console.log(`Pronto: ${preenchidos} anúncio(s) com descrição nova.`);
} finally {
  await db.end();
}
