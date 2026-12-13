// Ponto de entrada: lê a configuração, abre o pool do banco e sobe o servidor.

import { carregarConfig } from "./config/env.js";
import { criarPool } from "./config/database.js";
import { criarApp } from "./app.js";
import { criarRawgClient } from "./clients/rawg.client.js";

const config = carregarConfig();
const db = criarPool(config.db);
const app = criarApp({
  db,
  rawg: criarRawgClient({ apiKey: config.rawg.apiKey }),
  corsOrigins: config.corsOrigins,
});

// No Express 5, um erro ao abrir a porta (ex.: já ocupada) chega neste mesmo callback.
const servidor = app.listen(config.port, config.host, async (erro) => {
  if (erro) {
    console.error(`Não consegui abrir http://${config.host}:${config.port} (${erro.code || erro.message}).`);
    if (erro.code === "EADDRINUSE") {
      console.error("A porta já está em uso: outra API ainda está ligada? Pare a outra ou mude o PORT no .env.");
    }
    await db.end();
    process.exit(1);
  }

  console.log(`API da STAYVILE em http://${config.host}:${config.port}`);
  if (!config.rawg.apiKey) {
    console.warn("RAWG_API_KEY vazia: buscar e anunciar jogos vão responder 502.");
  }

  // Só avisa: a API continua no ar e o /health mostra quando o banco voltar.
  try {
    await db.query("SELECT 1");
    console.log(`Banco conectado: ${config.db.database} em ${config.db.host}:${config.db.port}`);
  } catch (err) {
    console.error(`Não consegui conectar no banco (${err.code || err.message}). Ele está ligado?`);
  }
});

// Ctrl+C ou parada do container: para de aceitar requisições e fecha o pool com calma.
function encerrar() {
  servidor.close(async () => {
    await db.end();
    process.exit(0);
  });
}
process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);
