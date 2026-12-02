# workflows/

Automação de CI com GitHub Actions.

| Arquivo | Quando roda | O que faz |
|---|---|---|
| [api.yml](api.yml) | Em cada PR e em cada merge na `main` que mexa em `apps/api/` | Instala as dependências (`npm ci`) e roda os testes da API (`npm test`) com Node 24 |

Os testes da API usam um banco de mentira, então o CI não precisa de MySQL. Lint entra quando o projeto adotar um.
