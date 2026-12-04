# apps/api/

Backend do STAYVILE.

Responsável pelos anúncios de jogos (com a ficha vinda do RAWG), pelo aluguel como assinatura mensal e pelas compras. É **multi-tenant**: cada empresa tem os seus membros e dados, e a pessoa escolhe a empresa ativa no login ([ADR 0009](../../docs/adr/0009-multi-tenant-com-empresas.md)). As rotas planejadas estão em [docs/api/rotas.md](../../docs/api/rotas.md).

**Stack:** Node.js 24 + Express 5 + mysql2, com o SQL escrito à mão ([ADR 0006](../../docs/adr/0006-node-express-mysql2-na-api.md)). Banco MySQL 8.4 ([ADR 0002](../../docs/adr/0002-mysql-como-banco.md)), com os scripts em [db/](db/).

## O que já funciona

| Método | Caminho | O que faz |
|---|---|---|
| `GET` | `/health` | Diz se a API está no ar e se consegue falar com o banco (`200` ou `503`) |
| `POST` | `/users` | Cria uma conta, ainda sem empresa |
| `GET` | `/users/me` | Mostra quem está logado e a empresa ativa (papel e `is_suspended` nela) |
| `PATCH` | `/users/me` | Altera nome, e-mail ou senha da própria conta |
| `DELETE` | `/users/me` | Desativa a própria conta, retira os anúncios e encerra as sessões |
| `POST` | `/auth/login` | Entra na conta, escolhendo a empresa (`company_id` opcional), e devolve o cookie de sessão (vale 3h) |
| `PUT` | `/auth/company` | Troca a empresa ativa da sessão |
| `POST` | `/auth/logout` | Encerra a sessão atual |
| `POST` | `/companies` | Cria uma empresa; quem cria vira admin |
| `GET` | `/companies` | Lista as empresas de quem está logado, com o papel em cada uma |
| `GET` `PATCH` `DELETE` | `/companies/:id` | Vê, renomeia ou desativa uma empresa (alterar só o admin dela) |
| `GET` `POST` | `/members` | Lista ou adiciona membros da empresa ativa (só admin) |
| `GET` `PATCH` `DELETE` | `/members/:user_id` | Vê um membro, muda o papel dele (admin) ou remove (admin, ou a própria pessoa saindo) |
| `GET` | `/rawg/games` | Busca jogos no RAWG para anunciar, marcando os que a pessoa já anuncia |
| `GET` `POST` | `/games` | Lista a vitrine da empresa ativa (filtros por nome, gênero, oferta e dono) ou anuncia um jogo do RAWG |
| `GET` `PATCH` `DELETE` | `/games/:id` | Vê a ficha, altera os preços ou retira o anúncio (dono ou admin) |
| `PUT` | `/games/:id/genres` | Troca a lista de gêneros do jogo (dono ou admin) |
| `GET` | `/genres`, `/genres/:id` | Lista ou mostra os gêneros (públicas) |
| `POST` `GET` | `/loans` | Inscreve-se no aluguel de um jogo, ou lista os aluguéis (os seus e os dos jogos que anuncia; o admin vê todos) |
| `GET` | `/loans/:id` | Mostra um aluguel, com status, meses pagos e prazo calculados |
| `POST` `GET` | `/loans/:id/payments` | Registra o próximo mês pago (dono do jogo ou admin) ou lista os meses |
| `POST` | `/loans/:id/return` | Devolve o jogo ou cancela a inscrição (quem alugou ou admin) |
| `POST` `GET` | `/purchases` | Compra um jogo (encerra o aluguel em aberto dele) ou lista as compras |
| `GET` | `/purchases/:id` | Mostra uma compra |
| `GET` | `/`, `/css/*`, `/js/*` | Serve o site ([apps/web/](../web/)) no mesmo endereço da API |

O que cada rota valida e responde está em [docs/api/rotas.md](../../docs/api/rotas.md#usuários). Ainda falta a capa enviada pelo dono (`PUT /games/:id/cover`).

### Como testar o login

**Pelo site:** com a API no ar, abra `http://127.0.0.1:3000`. Dá para criar uma conta na própria página, ou entrar com as contas do seed depois de dar uma senha a elas:

```bash
npm run senha-dev                       # todas as contas do seed que ainda estão sem login
npm run senha-dev -- dani@example.com   # só as contas indicadas (troca a senha)
```

O script gera uma senha aleatória para cada conta e mostra no terminal uma única vez. Ele só roda com `DB_HOST` apontando para o próprio computador, para não mexer no banco do EasyPanel por engano.

**Pelo Postman** ou outro cliente que guarde o cookie (as contas do `seed.sql` não entram sem o `senha-dev`, porque a senha delas é só um marcador):

1. `POST /users` com nome, e-mail e senha.
2. `POST /auth/login` com o e-mail e a senha. A conta ainda não tem empresa, então `active_company` vem `null`.
3. `POST /companies` com `{ "name": "Minha Locadora" }`. Quem cria vira admin.
4. `PUT /auth/company` com o `id` devolvido. Agora as rotas de `/members` funcionam.

Para colocar outra pessoa na empresa, ela cria a conta (`POST /users`) e um admin faz `POST /members` com o e-mail dela.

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
| [src/clients/](src/clients/) | APIs externas. Por enquanto, o cliente do RAWG |
| [src/errors/](src/errors/) | `AppError`: os erros previstos nas rotas (status, código e mensagem) |
| [tests/](tests/) | Testes automatizados do backend. [tests/apoio/](tests/apoio/) tem os repositórios em memória usados no lugar do MySQL, o RAWG falso (sem rede) e os atalhos para subir a API nos testes |

Arquivos de entrada:

- [src/app.js](src/app.js) monta a aplicação. Recebe o banco, os repositórios, o serviço de senha e o cliente do RAWG por parâmetro, o que permite testar sem MySQL e sem rede.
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
npm run test:mysql  # roda os testes de integração com o MySQL local (lê o .env)
npm run senha-dev   # dá uma senha de teste às contas do seed, só no banco local
```

O `npm test` é o que roda no CI. O `test:mysql` roda os arquivos `tests/*.mysql.test.js`, que conferem o SQL dos repositórios contra o banco local, com o seed carregado. Eles usam o RAWG falso, sem rede. Criam contas `integ-...@teste.local`, empresas `integ-...`, jogos, aluguéis, pagamentos, compras e um gênero de teste, e apagam tudo no fim. Os dados do seed são só lidos.

Com a API no ar, o site abre em `http://127.0.0.1:3000`, e `http://127.0.0.1:3000/health` mostra se o banco responde. A resposta esperada é:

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
- **Ordem das respostas de erro:** formato inválido (`400`), depois permissão (`403`), depois existência (`404`). Assim, um membro que tenta ver outro membro recebe `403`, mesmo que ele não exista, e não descobre quais ids existem.
- **E-mail repetido** é barrado pelo `UNIQUE` do banco, e a API só traduz o erro para `409`. Isso vale mesmo com dois cadastros ao mesmo tempo.
- **Troca de senha e desativação rodam em transação**: a alteração e o encerramento das sessões são gravados juntos, ou nenhum dos dois.

## Decisões do multi-tenant

- **A empresa ativa fica na sessão** (`sessions.company_id`), e as rotas não levam a empresa no caminho ([ADR 0009](../../docs/adr/0009-multi-tenant-com-empresas.md)). O middleware `exigirLogin` coloca em `req.empresa` a empresa ativa e o papel nela; `exigirEmpresa` barra quem não escolheu (`403 NO_ACTIVE_COMPANY`); `exigirAdmin` confere o papel **na empresa ativa**.
- **O papel é lido do banco a cada requisição**, junto com a sessão. Promover, rebaixar ou remover alguém vale na hora, sem esperar novo login.
- **Registro de outra empresa responde `404`**, para não revelar que existe. Toda consulta dos repositórios recebe o `companyId`.
- **Ids inteiros** ([ADR 0008](../../docs/adr/0008-chaves-inteiras-com-auto-increment.md)). No caminho, `exigirId` aceita só inteiro maior que 0; no body, o id vem como número.
- **Sair de uma empresa não é sair da conta**: as sessões que estavam nela ficam sem empresa ativa, e a pessoa escolhe outra.

## Decisões dos jogos

- **A ficha vem do RAWG, o anúncio vem de quem chama.** O `POST /games` recebe só o `rawg_id` e os preços. Nome, data, capa e gêneros são buscados pelo backend, com a chave que fica só no servidor ([src/clients/rawg.client.js](src/clients/rawg.client.js)).
- **Falha do RAWG vira `502 RAWG_UNAVAILABLE`.** Isso vale para sem chave, sem resposta em 8 s, erro do RAWG e resposta que não é JSON. O motivo vai para o log, sem a chave. O anúncio não grava nada pela metade: a ficha é buscada antes da transação.
- **Gêneros:** os do seed mantêm o nome em português. Um gênero novo do RAWG é criado na hora, com o nome em inglês (`INSERT ... ON DUPLICATE KEY UPDATE`).
- **Preços vão como número na resposta.** O mysql2 devolve `DECIMAL` como texto (`"9.90"`), e o model converte. No body, preço em texto (`"9.90"`) é recusado.
- **Regras de preço no `PATCH`** contam o preço que não foi enviado. O `CHECK` do banco é a segunda trava.
- **Quem sai da empresa tem os anúncios dela retirados**, e eles somem da vitrine.

## Decisões dos aluguéis e das compras

- **O status vem da view `loans_status`** ([ADR 0005](../../docs/adr/0005-aluguel-como-assinatura-mensal.md)). A API lê `status`, meses pagos, vencimento e prazo da view, em vez de repetir a regra. A suspensão (`is_suspended`) também sai dela, filtrada pela empresa.
- **As regras comuns ficam num lugar só** ([src/services/consumo.js](src/services/consumo.js)): para quem é o pedido, se o jogo e a pessoa são da empresa ativa e se ela está suspensa. As duas rotas respondem na mesma ordem: `403`, `404`, `403 USER_SUSPENDED` e os `409`.
- **Pagamento com a linha do aluguel travada** (`SELECT ... FOR UPDATE`). Dois pagamentos ao mesmo tempo esperam um pelo outro. O segundo enxerga o mês que o primeiro gravou e recebe `409 ALREADY_PAID_AHEAD`, em vez de duplicar o mês.
- **O 1º mês começa no pagamento; os seguintes, no vencimento do anterior**, mesmo pagos atrasados. O vencimento (+30 dias) é calculado pelo banco (coluna gerada), e "o mês já começou" usa o relógio do banco.
- **Corridas que o banco barra:** duas inscrições do mesmo jogo (`UNIQUE` com `open_flag`) e duas compras do mesmo jogo (`UNIQUE user_id, game_id`). A API só traduz o erro para `409`.
- **A compra que vem do aluguel** encerra o aluguel e grava o `loan_id` na mesma transação. Se a compra falhar, o aluguel continua aberto.
- **Quem alugou não marca o próprio pagamento**, nem sendo admin. O dono do jogo não devolve no lugar de quem alugou.

## Decisões do site

- **A API serve o site** (pasta `apps/web`), no mesmo endereço. Assim o cookie de sessão (`HttpOnly`, `SameSite=Lax`) vai junto em toda chamada da página, sem CORS e sem guardar token no JavaScript. No deploy, a imagem precisa levar as duas pastas, `apps/api` e `apps/web`.
- **Só a página e as pastas `css/` e `js/` ficam públicas.** README, testes e `package.json` do site não são servidos. As rotas do site vêm depois das rotas da API, então um arquivo nunca toma o lugar de uma rota. Sem a pasta do site, essas rotas só respondem `404`.
- **Cabeçalhos de segurança em todas as respostas** ([src/middlewares/seguranca.js](src/middlewares/seguranca.js)): `Content-Security-Policy` só deixa a página carregar script, estilo e chamadas do próprio endereço, e imagens do próprio endereço e de `media.rawg.io` (as capas). Junto vão `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: same-origin`.
- **Senha para as contas do seed:** o `npm run senha-dev` existe só para testar pelo site com os dados de exemplo. O seed continua sem senha nenhuma no repositório.
