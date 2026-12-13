# workflows/

Automação de CI com GitHub Actions.

| Arquivo | Quando roda | O que faz |
|---|---|---|
| [api.yml](api.yml) | Em cada PR e em cada merge na `main` que mexa em `apps/api/` | Instala as dependências (`npm ci`) e roda os testes da API (`npm test`) com Node 24 |
| [web.yml](web.yml) | Em cada PR e em cada merge na `main` que mexa em `apps/web/` | `npm ci`, ESLint, testes das regras de tela e `next build` (que confere os tipos), com Node 24 |

Os testes da API usam um banco de mentira, então o CI não precisa de MySQL. O build do frontend não chama a API.
