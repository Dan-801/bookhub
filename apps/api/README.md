# apps/api/

Backend do STAYVILE.

Responsável pelos anúncios de jogos (com a ficha vinda do RAWG), pelo aluguel como assinatura mensal e pelas compras. As rotas planejadas estão em [docs/api/rotas.md](../../docs/api/rotas.md).

**Stack:** Node.js 24 + Express 5 + mysql2, com o SQL escrito à mão ([ADR 0006](../../docs/adr/0006-node-express-mysql2-na-api.md)). Banco MySQL 8.4 ([ADR 0002](../../docs/adr/0002-mysql-como-banco.md)), com os scripts em [db/](db/).

## O que já funciona

| Método | Caminho | O que faz |
|---|---|---|
| `GET` | `/health` | Diz se a API está no ar e se consegue falar com o banco (`200` ou `503`) |
| `POST` | `/users` | Cria uma conta (sempre `member`) |
| `POST` | `/auth/login` | Entra na conta e devolve o cookie de sessão (vale 3h) |
| `POST` | `/auth/logout` | Encerra a sessão atual |
| `GET` | `/users/me` | Mostra quem está logado, com `is_suspended` |
| `GET` | `/users` | Lista as contas, com busca e paginação (só admin) |
| `GET` | `/users/:id` | Mostra uma conta (o dono ou um admin) |
| `PATCH` | `/users/:id` | Altera nome, e-mail, senha ou papel (o dono ou um admin) |
| `DELETE` | `/users/:id` | Desativa a conta, retira os anúncios e encerra as sessões |

O que cada rota valida e responde está em [docs/api/rotas.md](../../docs/api/rotas.md#usuários). As demais rotas entram nos próximos PRs: jogos e gêneros, aluguéis e compras.

### Como testar o login

As contas do `seed.sql` não entram: a senha delas é só um marcador. Crie uma conta pela rota e, se precisar de um admin, promova pelo banco:

```sql
UPDATE users SET role = 'admin' WHERE email = 'seu-email@exemplo.com';
```

O cookie da sessão (`stayvile_sessao`) é `Secure`. O navegador só o aceita por HTTPS, com exceção de `http://localhost` e `http://127.0.0.1`.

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
| [tests/](tests/) | Testes automatizados do backend. [tests/apoio/](tests/apoio/) tem os repositórios em memória usados no lugar do MySQL |

Arquivos de entrada:

- [src/app.js](src/app.js) monta a aplicação. Recebe o banco, os repositórios e o serviço de senha por parâmetro, o que permite testar sem MySQL.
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
npm run test:mysql  # roda o teste de integração com o MySQL local (lê o .env)
```

O `npm test` é o que roda no CI. O `test:mysql` confere o SQL dos repositórios contra o banco local, com o seed carregado. Ele cria contas `integ-...@teste.local` e apaga todas no fim.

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
- **Collation da conexão `utf8mb4_0900_ai_ci`**, a padrão do MySQL 8.4 e a mesma com que a view `loans_status` foi criada. Com outra collation, comparar o `status` da view com um texto dá erro `Illegal mix of collations`.

## Decisões do login

- **Sessão no banco, cookie de 3h** ([ADR 0004](../../docs/adr/0004-autenticacao-sessao-no-banco.md)). No banco fica só o hash SHA-256 do token. O login apaga as sessões vencidas daquele usuário.
- **Senha com scrypt, do próprio Node** ([ADR 0007](../../docs/adr/0007-hash-de-senha-com-scrypt.md)), sem dependência nova.
- **Ordem das respostas de erro:** formato inválido (`400`), depois permissão (`403`), depois existência (`404`). Assim, um membro que tenta ver outra conta recebe `403`, mesmo que ela não exista, e não descobre quais ids existem.
- **E-mail repetido** é barrado pelo `UNIQUE` do banco, e a API só traduz o erro para `409`. Isso vale mesmo com dois cadastros ao mesmo tempo.
- **Troca de senha e desativação rodam em transação**: a alteração e o encerramento das sessões são gravados juntos, ou nenhum dos dois.
