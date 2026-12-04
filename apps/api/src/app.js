// Monta a aplicação Express: leitura de JSON, rotas e tratamento de erros.
//
// O banco chega por parâmetro (em vez de ser importado aqui dentro) para que
// os testes consigam trocar por um banco de mentira, sem MySQL ligado. Pelo
// mesmo motivo, os repositórios podem ser trocados por uma versão em memória.

import express from "express";
import { criarRepositorios } from "./repositories/index.js";
import { criarAuthService } from "./services/auth.service.js";
import { criarUsuariosService } from "./services/usuarios.service.js";
import { criarEmpresasService } from "./services/empresas.service.js";
import { criarMembrosService } from "./services/membros.service.js";
import { criarSenhaService } from "./services/senha.service.js";
import { criarExigirLogin } from "./middlewares/autenticacao.js";
import { rotasHealth } from "./routes/health.routes.js";
import { rotasAuth } from "./routes/auth.routes.js";
import { rotasUsuarios } from "./routes/usuarios.routes.js";
import { rotasEmpresas } from "./routes/empresas.routes.js";
import { rotasMembros } from "./routes/membros.routes.js";
import { rotaInexistente } from "./middlewares/rota-inexistente.js";
import { tratarErros } from "./middlewares/tratar-erros.js";

export function criarApp({ db, repositorios = criarRepositorios(db), senha = criarSenhaService() }) {
  const authService = criarAuthService({ repositorios, senha });
  const usuariosService = criarUsuariosService({ repositorios, senha });
  const empresasService = criarEmpresasService({ repositorios });
  const membrosService = criarMembrosService({ repositorios });
  const exigirLogin = criarExigirLogin({ authService });

  const app = express();

  app.disable("x-powered-by"); // não anunciar que é Express
  app.use(express.json({ limit: "100kb" }));

  app.use(rotasHealth({ db }));
  app.use(rotasAuth({ authService, exigirLogin }));
  app.use(rotasUsuarios({ usuariosService, exigirLogin }));
  app.use(rotasEmpresas({ empresasService, exigirLogin }));
  app.use(rotasMembros({ membrosService, exigirLogin }));

  app.use(rotaInexistente);
  app.use(tratarErros);

  return app;
}
