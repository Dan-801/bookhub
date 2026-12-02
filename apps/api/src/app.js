// Monta a aplicação Express: leitura de JSON, rotas e tratamento de erros.
//
// O banco chega por parâmetro (em vez de ser importado aqui dentro) para que
// os testes consigam trocar por um banco de mentira, sem MySQL ligado.

import express from "express";
import { rotasHealth } from "./routes/health.routes.js";
import { rotaInexistente } from "./middlewares/rota-inexistente.js";
import { tratarErros } from "./middlewares/tratar-erros.js";

export function criarApp({ db }) {
  const app = express();

  app.disable("x-powered-by"); // não anunciar que é Express
  app.use(express.json({ limit: "100kb" }));

  app.use(rotasHealth({ db }));

  app.use(rotaInexistente);
  app.use(tratarErros);

  return app;
}
