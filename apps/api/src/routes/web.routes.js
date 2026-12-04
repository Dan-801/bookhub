import express, { Router } from "express";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// A pasta do site (apps/web), vizinha da pasta da API.
export const PASTA_WEB_PADRAO = fileURLToPath(new URL("../../../web/", import.meta.url));

// Serve o site no mesmo endereço da API. Assim o cookie de sessão (SameSite=Lax)
// vai junto nas chamadas da página sem configurar CORS.
//
// Só a página e as pastas css/ e js/ ficam públicas: README, testes e package.json
// do site não são servidos. Uma pasta inexistente só faz essas rotas caírem no 404.
export function rotasWeb({ pastaWeb = PASTA_WEB_PADRAO } = {}) {
  const router = Router();
  const opcoes = { index: false, dotfiles: "ignore", fallthrough: true };

  router.get("/", (req, res, next) => {
    res.sendFile(join(pastaWeb, "index.html"), (erro) => {
      if (erro) {
        next();
      }
    });
  });
  router.use("/css", express.static(join(pastaWeb, "css"), opcoes));
  router.use("/js", express.static(join(pastaWeb, "js"), opcoes));

  return router;
}
