# tests/

Testes automatizados do site, com `node --test` (rode `npm test` na pasta `apps/web`).

| Arquivo | O que confere |
|---|---|
| [regras.test.js](regras.test.js) | Os botões de cada jogo e de cada aluguel conforme quem está logado, a leitura dos preços e as mensagens de erro |
| [api.test.js](api.test.js) | As chamadas HTTP, com um `fetch` falso: corpo, cookie da mesma origem, erros da API e de rede, e a paginação de `todas` |

Não precisam de navegador nem de API ligada: só cobrem os módulos que não mexem na tela.
