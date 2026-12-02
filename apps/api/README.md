# apps/api/

Backend do STAYVILE.

Responsável pelos anúncios de jogos (com a ficha vinda do RAWG), pelo aluguel como assinatura mensal e pelas compras. As rotas planejadas estão em [docs/api/rotas.md](../../docs/api/rotas.md).

**Stack:** Node.js 24 + Express 5 + mysql2, com o SQL escrito à mão ([ADR 0006](../../docs/adr/0006-node-express-mysql2-na-api.md)). Banco MySQL 8.4 ([ADR 0002](../../docs/adr/0002-mysql-como-banco.md)), com os scripts em [db/](db/).

## O que já funciona

| Método | Caminho | O que faz |
|---|---|---|
| `GET` | `/health` | Diz se a API está no ar e se consegue falar com o banco (`200` ou `503`) |

As demais rotas entram nos próximos PRs: usuários e login, jogos e gêneros, aluguéis e compras.

## Organização em camadas

A requisição passa pelas camadas nesta ordem, e a resposta volta pelo caminho inverso:

```
routes → middlewares → controllers → services → repositories → models
```

| Pasta | Para que serve |
|---|---|
| [src/routes/](src/routes/) | Liga cada URL ao controller certo |
| [src/middlewares/](src/middlewares/) | Autenticação, validação, rota inexistente e o tratamento central de erros |
| [src/controllers/](src/controllers/) | Recebe a requisição e devolve a resposta |
| [src/services/](src/services/) | Regras de negócio |
| [src/repositories/](src/repositories/) | Consultas ao banco |
| [src/models/](src/models/) | Entidades e schemas |
| [src/config/](src/config/) | Variáveis de ambiente e conexão com o banco |
| [src/errors/](src/errors/) | `AppError`: os erros previstos nas rotas (status, código e mensagem) |
| [tests/](tests/) | Testes automatizados do backend |

Arquivos de entrada:

- [src/app.js](src/app.js) monta a aplicação. Recebe o banco por parâmetro, o que permite testar sem MySQL.
- [src/server.js](src/server.js) lê a configuração, abre o pool do banco e sobe o servidor.

## Como rodar

### Pré-requisitos

- **Node.js 24** ou mais novo (`node -v`).
- **MySQL 8.4 ligado**, com o `schema.sql` e o `seed.sql` rodados. No computador, use o MySQL local descrito em [db/README.md](db/README.md#banco-local-desenvolvimento).
- **`.env` na raiz do repositório**, copiado do [.env.example](../../.env.example) e preenchido.

### Comandos

Rode a partir desta pasta (`apps/api/`):

```bash
npm install     # uma vez, instala o Express e o mysql2
npm run dev     # sobe a API e reinicia sozinha a cada arquivo salvo
npm start       # sobe a API sem reiniciar sozinha
npm test        # roda os testes (não precisa de MySQL ligado)
```

Com a API no ar, abra `http://127.0.0.1:3000/health`. A resposta esperada é:

```json
{ "status": "ok", "db": "ok" }
```

Se aparecer `503` com `DB_UNAVAILABLE`, o banco não está ligado ou o `.env` está errado. Veja o runbook [banco-local-nao-conecta.md](../../docs/runbooks/banco-local-nao-conecta.md).

## Decisões do esqueleto

- **Formato de erro único**, como em `docs/api/rotas.md`: `{ "error": { "code", "message", "details" } }`. Rota inexistente responde `404`, JSON malformado ou corpo acima de 100 kB responde `400`, e erro inesperado responde `500` sem mostrar detalhes internos.
- **A API escuta só em 127.0.0.1** no computador. No EasyPanel, o serviço usa `HOST=0.0.0.0`.
- **Conexão com o banco sempre por TLS e em UTC** ([ADR 0006](../../docs/adr/0006-node-express-mysql2-na-api.md#consequências)).
- **Porta ocupada** (outra API ainda ligada): a API avisa e sai com erro, em vez de fingir que subiu.
