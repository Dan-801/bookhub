// Monta a aplicação Express: CORS, leitura de JSON, rotas e tratamento de erros.
//
// O banco chega por parâmetro (em vez de ser importado aqui dentro) para que
// os testes consigam trocar por um banco de mentira, sem MySQL ligado. Pelo
// mesmo motivo, os repositórios podem ser trocados por uma versão em memória.

import express from "express";
import cors from "cors";
import { criarRepositorios } from "./repositories/index.js";
import { criarAuthService } from "./services/auth.service.js";
import { criarUsuariosService } from "./services/usuarios.service.js";
import { criarEmpresasService } from "./services/empresas.service.js";
import { criarMembrosService } from "./services/membros.service.js";
import { criarJogosService } from "./services/jogos.service.js";
import { criarGenerosService } from "./services/generos.service.js";
import { criarAlugueisService } from "./services/alugueis.service.js";
import { criarComprasService } from "./services/compras.service.js";
import { criarRawgClient } from "./clients/rawg.client.js";
import { criarSenhaService } from "./services/senha.service.js";
import { criarExigirLogin } from "./middlewares/autenticacao.js";
import { rotasHealth } from "./routes/health.routes.js";
import { rotasAuth } from "./routes/auth.routes.js";
import { rotasUsuarios } from "./routes/usuarios.routes.js";
import { rotasEmpresas } from "./routes/empresas.routes.js";
import { rotasMembros } from "./routes/membros.routes.js";
import { rotasJogos } from "./routes/jogos.routes.js";
import { rotasGeneros } from "./routes/generos.routes.js";
import { rotasAlugueis } from "./routes/alugueis.routes.js";
import { rotasCompras } from "./routes/compras.routes.js";
import { cabecalhosDeSeguranca } from "./middlewares/seguranca.js";
import { rotaInexistente } from "./middlewares/rota-inexistente.js";
import { tratarErros } from "./middlewares/tratar-erros.js";

// rawg: o cliente da API do RAWG. Sem ele (ou sem chave), as rotas que consultam o
// RAWG respondem 502 e o resto funciona. Os testes passam um RAWG falso.
// corsOrigins: os endereços do frontend que o navegador pode usar para chamar a API.
export function criarApp({
  db,
  repositorios = criarRepositorios(db),
  senha = criarSenhaService(),
  rawg = criarRawgClient(),
  corsOrigins = ["http://localhost:3001"],
}) {
  const authService = criarAuthService({ repositorios, senha });
  const usuariosService = criarUsuariosService({ repositorios, senha });
  const empresasService = criarEmpresasService({ repositorios });
  const membrosService = criarMembrosService({ repositorios });
  const jogosService = criarJogosService({ repositorios, rawg });
  const generosService = criarGenerosService({ repositorios });
  const alugueisService = criarAlugueisService({ repositorios });
  const comprasService = criarComprasService({ repositorios });
  const exigirLogin = criarExigirLogin({ authService });

  const app = express();

  app.disable("x-powered-by"); // não anunciar que é Express

  // 1. CORS antes de tudo: senão uma rota responde sem o cabeçalho Access-Control-Allow-Origin.
  // Só as origens do .env (CORS_ORIGINS), nunca cors() liberando qualquer site. Ele também
  // responde sozinho o OPTIONS (preflight) que o navegador manda antes de um POST com JSON
  // ou com Authorization.
  // O frontend em Next.js chama a API pelo servidor dele, onde não há CORS (é uma regra do
  // navegador). Isto vale para quando uma página chamar a API direto do navegador.
  app.use(cors({ origin: corsOrigins, allowedHeaders: ["Content-Type", "Authorization"] }));
  app.use(cabecalhosDeSeguranca);
  app.use(express.json({ limit: "100kb" }));

  app.use(rotasHealth({ db }));
  app.use(rotasAuth({ authService, exigirLogin }));
  app.use(rotasUsuarios({ usuariosService, exigirLogin }));
  app.use(rotasEmpresas({ empresasService, exigirLogin }));
  app.use(rotasMembros({ membrosService, exigirLogin }));
  app.use(rotasJogos({ jogosService, exigirLogin }));
  app.use(rotasGeneros({ generosService }));
  app.use(rotasAlugueis({ alugueisService, exigirLogin }));
  app.use(rotasCompras({ comprasService, exigirLogin }));

  app.use(rotaInexistente);
  app.use(tratarErros);

  return app;
}
