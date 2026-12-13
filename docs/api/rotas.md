# Rotas da API

Planejamento das rotas da API da STAYVILE antes da implementação.

O objetivo é deixar claro o que cada rota recebe, o que valida e o que responde, para servir de referência ao backend. Tudo aqui segue a [modelagem de dados](../architecture/modelagem-dados.md). Quando as rotas forem implementadas, o contrato detalhado vai para o `openapi.yaml`.

A STAYVILE funciona como um marketplace: qualquer usuário anuncia os próprios jogos e escolhe se oferece cada um para **alugar** (assinatura mensal, ver [ADR 0005](../adr/0005-aluguel-como-assinatura-mensal.md)), para **vender** (valor maior, vitalício) ou as duas coisas. Os jogos são digitais, então não há controle de cópias. No texto, aluguel e empréstimo são a mesma coisa; o recurso continua se chamando `/loans`.

A STAYVILE é **multi-tenant** ([ADR 0009](../adr/0009-multi-tenant-com-empresas.md)): cada empresa (uma locadora, um clube, uma loja) tem os seus membros, anúncios, aluguéis e compras, separados das outras empresas. A mesma pessoa pode participar de várias empresas, com um papel em cada uma.

## Entidades da entrega e onde estão na STAYVILE

A STAYVILE é uma biblioteca de jogos, então algumas entidades do BookHub têm outro nome aqui.

| Entidade da entrega | Na STAYVILE | Recurso | Tabela |
|---|---|---|---|
| Usuários | Usuários | `/users`, `/auth` | `users`, `sessions` |
| Obras | Jogos | `/games` | `games` |
| Categorias | Gêneros | `/genres` | `genres`, `game_genres` |
| Empresas | Empresas | `/companies` | `companies` |
| Relação entre usuários e empresas | Membros da empresa | `/members`, `PUT /auth/company` | `company_users` |
| *(além da entrega)* | Aluguéis (empréstimos) | `/loans` | `loans`, `loan_payments` |
| *(além da entrega)* | Compras | `/purchases` | `purchases` |

- **Gêneros entram no MVP** por causa desta entrega.
- **Aluguéis e compras** não estão na lista da entrega, mas são o centro do MVP (inscrever no aluguel, registrar os pagamentos, devolver e comprar). Sem eles o backend não fica planejado.
- **Empresas e membros** entraram depois da avaliação de 03/12/2026. O papel (`member` ou `admin`) é por empresa, em `company_users`, e não fica mais em `users` ([ADR 0009](../adr/0009-multi-tenant-com-empresas.md)).

## Regras gerais

Valem para todas as rotas, salvo quando a rota disser outra coisa.

- **Formato:** corpo da requisição e da resposta em JSON. Datas em ISO 8601, em UTC (ex.: `2026-11-04T14:30:00Z`).
- **IDs:** números inteiros gerados pelo banco ([ADR 0008](../adr/0008-chaves-inteiras-com-auto-increment.md)). No caminho, um id que não seja inteiro maior que 0 (`abc`, `0`, `1.5`) retorna `400`. No body, o id vai como número (`"game_id": 3`), não como texto.
- **Empresa ativa:** as rotas de dados (membros, jogos, aluguéis e compras) trabalham só com a empresa ativa da sessão (ver [Login e empresa ativa](#login-e-empresa-ativa)). A empresa não vai no caminho nem no body.
- **Registro inexistente:** um ID no caminho ou no body que não existe, que aponta para um registro desativado (`deleted_at` preenchido) ou que é **de outra empresa** retorna `404`. O registro de outra empresa responde como se não existisse, para não revelar que existe.
- **Campos não aceitos:** campo desconhecido ou que a rota não permite alterar retorna `400`. A API não ignora em silêncio o que não vai usar.
- **Senha:** `password_hash` nunca aparece em resposta.
- **Campos calculados:** `status`, `months_paid`, `paid_until` e `renewal_deadline` (aluguéis) e `is_suspended` (membros e empresa ativa, sempre calculado só com os aluguéis daquela empresa) aparecem nas respostas, mas não são gravados e não são aceitos no body. Ver [Decisões de modelagem](../architecture/modelagem-dados.md#decisões-de-modelagem).
- **Listas:** paginadas com `page` (padrão `1`) e `limit` (padrão `20`, máximo `100`). A resposta vem como `{ "data": [...], "page": 1, "limit": 20, "total": 57 }`.

### Autenticação e permissão

O login usa **sessão guardada no banco** ([ADR 0004](../adr/0004-autenticacao-sessao-no-banco.md)):

- No `POST /auth/login`, o backend gera um token aleatório e o devolve no cookie `stayvile_sessao`, com `HttpOnly`, `Secure` e `SameSite=Lax`, e também no campo `token` do corpo. No banco (`sessions`) fica só o hash SHA-256 do token.
- **O token vai de volta de um destes jeitos** ([ADR 0010](../adr/0010-frontend-nextjs-e-token-bearer.md)):
  - `Authorization: Bearer <token>`: é como o servidor do Next (o frontend, `apps/web`) chama a API. O token fica num cookie `HttpOnly` do próprio Next, que o JavaScript do navegador não lê.
  - cookie `stayvile_sessao`: para clientes que guardam o cookie, como o Postman.
  - Com os dois, vale o `Authorization`.
- **A sessão vale 3 horas a partir do login**, sem renovar com o uso. Depois disso o usuário precisa entrar de novo.
- A cada requisição, o backend procura a sessão do token. Sessão inexistente, expirada ou encerrada conta como sem login válido.
- No `POST /auth/logout`, a sessão é apagada no banco e o cookie é limpo.
- **A sessão guarda a empresa ativa** (`sessions.company_id`). Ela é escolhida no login ou trocada depois com `PUT /auth/company`. Uma sessão pode estar sem empresa ativa: logo depois do cadastro, ou quando a pessoa participa de várias empresas e ainda não escolheu.

Cada rota indica quem pode chamá-la:

| Nível | Quem |
|---|---|
| Pública | Qualquer pessoa, sem login |
| Logado | Qualquer usuário logado, com ou sem empresa ativa |
| Membro | Usuário logado **com uma empresa ativa**, de qualquer papel nela (`member` ou `admin`) |
| Dono ou admin | O membro dono do registro, ou um `admin` da empresa ativa. Cada rota diz quem é o dono: o próprio vínculo, o jogo que o membro anunciou, ou o aluguel ou a compra que ele fez |
| Admin | Só quem tem `role = admin` **na empresa ativa** (`company_users.role`). Ser admin de uma empresa não dá poder nenhum nas outras |

Em todas as rotas: **sem login válido → `401`; rota de membro sem empresa ativa → `403` (`NO_ACTIVE_COMPANY`); logado, mas sem permissão → `403`.**

### CORS

A API libera no CORS só as origens listadas em `CORS_ORIGINS` no `.env` (padrão `http://localhost:3001`, o frontend). O `cors` é registrado antes das rotas e responde sozinho o `OPTIONS` (preflight) dos pedidos com JSON ou `Authorization`. O frontend chama a API pelo servidor do Next, onde não há CORS; a regra vale para quando uma página chamar a API direto do navegador.

### Status codes usados

| Status | Quando |
|---|---|
| `200 OK` | Consulta ou alteração feita, com corpo na resposta |
| `201 Created` | Registro criado |
| `204 No Content` | Operação feita, sem corpo na resposta (desativar, logout) |
| `400 Bad Request` | Campo obrigatório faltando, formato inválido ou campo não aceito |
| `401 Unauthorized` | Rota exige login e não há login válido, ou credenciais erradas no login |
| `403 Forbidden` | Usuário logado, mas sem permissão para a operação |
| `404 Not Found` | Registro não existe ou está desativado |
| `409 Conflict` | Dados válidos, mas que contrariam uma regra do negócio (e-mail repetido, jogo já comprado) |
| `502 Bad Gateway` | O RAWG não respondeu ou respondeu com erro |
| `500 Internal Server Error` | Erro inesperado no servidor |
| `503 Service Unavailable` | Só no `GET /health`: a API está no ar, mas não consegue falar com o banco |

### Formato de erro

Toda resposta de erro segue o mesmo formato:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos.",
    "details": [
      { "field": "email", "message": "Formato de e-mail inválido." }
    ]
  }
}
```

`details` só aparece em erros de validação (`400`).

Códigos usados até agora:

| Código | Status | Quando |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Dados inválidos, com os campos em `details` |
| `UNAUTHORIZED` | 401 | Rota exige login e não há sessão válida |
| `INVALID_CREDENTIALS` | 401 | Login com e-mail ou senha errados, ou conta desativada |
| `WRONG_CURRENT_PASSWORD` | 401 | `current_password` errada ao trocar a própria senha |
| `FORBIDDEN` | 403 | Logado, mas sem permissão |
| `NOT_A_MEMBER` | 403 | Login ou troca de empresa para uma empresa de que a pessoa não participa (ou que não existe) |
| `NO_ACTIVE_COMPANY` | 403 | Rota de membro chamada por uma sessão sem empresa ativa |
| `NOT_FOUND` | 404 | Registro não existe, está desativado ou é de outra empresa, inclusive rota inexistente |
| `EMAIL_ALREADY_USED` | 409 | E-mail já pertence a outra conta, inclusive desativada |
| `ALREADY_MEMBER` | 409 | Adicionar à empresa quem já participa dela |
| `LAST_ADMIN` | 409 | A operação deixaria uma empresa sem admin (remover o último admin, ou ele desativar a conta) |
| `HAS_OPEN_LOAN` | 409 | Desativar conta, remover membro, desativar empresa ou retirar anúncio com aluguel em aberto |
| `GAME_CURRENTLY_LOANED` | 409 | Desativar conta ou remover membro com jogo anunciado que está alugado agora |
| `GAME_ALREADY_LISTED` | 409 | Anunciar um jogo que o usuário já anuncia na empresa ativa, inclusive anúncio retirado |
| `INTERNAL_ERROR` | 500 | Erro inesperado |
| `USER_SUSPENDED` | 403 | Alugar ou comprar estando suspenso na empresa (aluguel com pagamento em atraso) |
| `RENTAL_NOT_OFFERED` | 409 | Alugar jogo sem `rental_price` |
| `SALE_NOT_OFFERED` | 409 | Comprar jogo sem `sale_price` |
| `OWN_GAME` | 409 | O dono alugando ou comprando o próprio jogo |
| `GAME_ALREADY_LOANED` | 409 | Já há aluguel em aberto (inclusive pendente) desse jogo para o usuário |
| `GAME_ALREADY_OWNED` | 409 | O usuário já comprou o jogo (vale para alugar e para comprar de novo) |
| `LOAN_CLOSED` | 409 | Pagar ou devolver um aluguel já encerrado |
| `ALREADY_PAID_AHEAD` | 409 | Pagar mais um mês quando já há um mês pago que ainda não começou |
| `RAWG_UNAVAILABLE` | 502 | O RAWG não respondeu, demorou mais de 8 s, respondeu com erro, ou a chave do RAWG não está configurada no servidor |
| `DB_UNAVAILABLE` | 503 | Só no `GET /health` |

Os demais entram com as rotas que os usam.

## Resumo das rotas

| Método | Caminho | Objetivo | Acesso |
|---|---|---|---|
| `GET` | `/health` | Ver se a API e o banco estão no ar (`200` ou `503`). Implementada | Pública |
| `POST` | `/users` | Criar conta. Implementada | Pública |
| `GET` | `/users/me` | Ver a própria conta e a empresa ativa. Implementada | Logado |
| `PATCH` | `/users/me` | Alterar nome, e-mail ou senha. Implementada | Logado |
| `DELETE` | `/users/me` | Desativar a própria conta. Implementada | Logado |
| `POST` | `/auth/login` | Entrar, escolhendo a empresa. Implementada | Pública |
| `PUT` | `/auth/company` | Trocar a empresa ativa. Implementada | Logado |
| `POST` | `/auth/logout` | Sair. Implementada | Logado |
| `POST` | `/companies` | Criar empresa (quem cria vira admin). Implementada | Logado |
| `GET` | `/companies` | Listar as minhas empresas. Implementada | Logado |
| `GET` | `/companies/:id` | Ver uma empresa de que participo. Implementada | Logado, membro dela |
| `PATCH` | `/companies/:id` | Renomear a empresa. Implementada | Logado, admin dela |
| `DELETE` | `/companies/:id` | Desativar a empresa. Implementada | Logado, admin dela |
| `GET` | `/members` | Listar os membros da empresa ativa. Implementada | Admin |
| `POST` | `/members` | Adicionar uma conta à empresa ativa. Implementada | Admin |
| `GET` | `/members/:user_id` | Ver um membro. Implementada | Dono ou admin |
| `PATCH` | `/members/:user_id` | Mudar o papel de um membro. Implementada | Admin |
| `DELETE` | `/members/:user_id` | Remover um membro, ou sair da empresa. Implementada | Dono ou admin |
| `GET` | `/rawg/games` | Buscar jogos no RAWG para anunciar. Implementada | Admin |
| `GET` | `/games` | Listar jogos anunciados na empresa. Implementada | Membro |
| `GET` | `/games/ranking` | Top 10 da semana: mais comprados e mais alugados. Implementada | Membro |
| `GET` | `/games/:id` | Ver a ficha de um jogo. Implementada | Membro |
| `POST` | `/games` | Anunciar jogo a partir do RAWG. Implementada | Admin |
| `PATCH` | `/games/:id` | Alterar preços e descrição. Implementada | Dono ou admin |
| `PUT` | `/games/:id/genres` | Definir os gêneros de um jogo. Implementada | Dono ou admin |
| `PUT` | `/games/:id/cover` | Enviar a capa do jogo (PR separado) | Dono ou admin |
| `DELETE` | `/games/:id` | Retirar o anúncio. Implementada | Dono ou admin |
| `GET` | `/genres` | Listar gêneros. Implementada | Pública |
| `GET` | `/genres/:id` | Ver um gênero. Implementada | Pública |
| `POST` | `/genres` | Cadastrar gênero a partir do RAWG | Admin da plataforma (pendente) |
| `PATCH` | `/genres/:id` | Renomear gênero | Admin da plataforma (pendente) |
| `DELETE` | `/genres/:id` | Excluir gênero | Admin da plataforma (pendente) |
| `POST` | `/loans` | Inscrever-se no aluguel de um jogo. Implementada | Membro |
| `GET` | `/loans` | Listar aluguéis. Implementada | Membro |
| `GET` | `/loans/:id` | Ver um aluguel. Implementada | Dono ou admin |
| `POST` | `/loans/:id/payments` | Registrar o pagamento do próximo mês. Implementada | Dono do jogo ou admin |
| `GET` | `/loans/:id/payments` | Listar os meses pagos. Implementada | Dono ou admin |
| `POST` | `/loans/:id/return` | Devolver ou cancelar. Implementada | Dono ou admin |
| `POST` | `/purchases` | Comprar um jogo. Implementada | Membro |
| `GET` | `/purchases` | Listar compras. Implementada | Membro |
| `GET` | `/purchases/:id` | Ver uma compra. Implementada | Dono ou admin |

## Usuários

A conta é da pessoa, não da empresa: o e-mail é único no sistema todo, e a mesma senha serve para todas as empresas. Por isso cada pessoa só vê e altera a própria conta (`/users/me`). Os dados das pessoas de uma empresa ficam em [Membros da empresa](#membros-da-empresa), com o admin dela.

Formato da **conta**, usado no login, em `GET /users/me`, `PATCH /users/me` e `PUT /auth/company`:

```json
{
  "id": 7,
  "name": "Ana Souza",
  "email": "ana@email.com",
  "created_at": "2026-12-04T13:00:00.000Z",
  "active_company": { "id": 1, "name": "Locadora Pixel", "role": "admin", "is_suspended": false }
}
```

`active_company` é `null` quando a sessão está sem empresa ativa. `role` e `is_suspended` são os da pessoa **naquela empresa**.

### `POST /users`

- **Objetivo:** criar uma conta. A conta nasce sem empresa. A pessoa entra numa criando uma (`POST /companies`) ou sendo adicionada por um admin (`POST /members`).
- **Acesso:** pública.
- **Body:**

  ```json
  { "name": "Ana Souza", "email": "ana@email.com", "password": "senha-forte-123" }
  ```

- **Validações:**
  - `name`: obrigatório, texto, sem só espaços, até 100 caracteres. É gravado sem espaços nas pontas.
  - `email`: obrigatório, formato de e-mail válido, até 150 caracteres. É gravado em minúsculas e sem espaços nas pontas.
  - `password`: obrigatório, no mínimo 8 caracteres. É gravado só como hash (scrypt, [ADR 0007](../adr/0007-hash-de-senha-com-scrypt.md)).
  - `role` não é aceito: o papel é por empresa.

| Status | Quando |
|---|---|
| `201` | Conta criada. Retorna `id`, `name`, `email` e `created_at` |
| `400` | Campo obrigatório faltando, formato inválido ou `role` enviado |
| `409` | Já existe conta com esse e-mail, inclusive conta desativada |

### `GET /users/me`

- **Objetivo:** ver a própria conta e a empresa ativa. É o que a página usa para saber quem está logado, em qual empresa e com qual papel. `active_company.is_suspended` serve para a página avisar quando a pessoa está suspensa naquela empresa (ver [Regras dos aluguéis](#regras-dos-aluguéis)).
- **Acesso:** logado.
- **Entrada:** nenhuma.

| Status | Quando |
|---|---|
| `200` | Retorna a conta |
| `401` | Não há login válido |

### `PATCH /users/me`

- **Objetivo:** alterar dados da própria conta. Só os campos enviados mudam.
- **Acesso:** logado.
- **Body (todos opcionais, pelo menos um):** `name`, `email`, `password`, `current_password`.
- **Validações:**
  - `name`, `email` e `password` seguem as mesmas regras do `POST /users`.
  - Para trocar a senha, é preciso enviar também `current_password`, e ela precisa estar correta.
  - Quando a senha muda, as outras sessões da pessoa são encerradas. A sessão atual continua ativa.
  - `role` não é aceito: o papel é por empresa e quem muda é um admin, em `PATCH /members/:user_id`.
  - Ninguém altera a conta de outra pessoa, nem um admin: a conta pode estar em várias empresas, e o admin de uma não manda nas outras.

| Status | Quando |
|---|---|
| `200` | Dados alterados. Retorna a conta |
| `400` | Body vazio, formato inválido, campo não aceito ou `password` sem `current_password` |
| `401` | Não há login válido, ou `current_password` errada |
| `409` | O novo e-mail já pertence a outra conta |

### `DELETE /users/me`

- **Objetivo:** desativar a própria conta. Preenche `deleted_at` e não apaga o registro, porque os aluguéis, as compras e os anúncios antigos continuam ligados a ele. Todas as sessões são encerradas, o cookie é limpo e os jogos que a pessoa anuncia são retirados (`deleted_at`) **em todas as empresas**. As compras feitas por outras pessoas desses jogos continuam valendo.
- **Acesso:** logado.
- **Validações (em todas as empresas da pessoa):**
  - Não desativa conta com aluguel em aberto (`returned_at` vazio).
  - Não desativa conta de quem anuncia jogo que está alugado agora por outra pessoa.
  - Não desativa conta de quem é o único admin de alguma empresa.

| Status | Quando |
|---|---|
| `204` | Conta desativada |
| `401` | Não há login válido |
| `409` | Tem aluguel em aberto (`HAS_OPEN_LOAN`), um jogo dela está alugado agora (`GAME_CURRENTLY_LOANED`) ou é o único admin de uma empresa (`LAST_ADMIN`) |

## Login e empresa ativa

### `POST /auth/login`

- **Objetivo:** entrar na conta e escolher a empresa ativa.
- **Acesso:** pública.
- **Body:**

  ```json
  { "email": "ana@email.com", "password": "senha-forte-123", "company_id": 1 }
  ```

- **Empresa ativa:**
  - Com `company_id`: entra naquela empresa. A pessoa precisa participar dela.
  - Sem `company_id`: quem participa de **uma** empresa entra direto nela. Quem participa de várias, ou de nenhuma, entra com `active_company: null` e escolhe depois com `GET /companies` e `PUT /auth/company`.
- **Validações:**
  - `email` e `password` obrigatórios. `company_id`, se enviado, precisa ser um inteiro maior que 0.
  - A mensagem de erro é a mesma para e-mail inexistente e senha errada, para não revelar quais e-mails têm conta.
  - Conta desativada não entra.
  - A empresa só é conferida depois da senha certa. Empresa inexistente, desativada ou de que a pessoa não participa dão a mesma resposta (`403 NOT_A_MEMBER`), para não revelar quais empresas existem.

| Status | Quando |
|---|---|
| `200` | Login feito. Cria a sessão (vale 3h) com a empresa ativa, devolve o cookie de sessão e retorna a conta |
| `400` | `email` ou `password` faltando, ou `company_id` inválido |
| `401` | E-mail ou senha errados, ou conta desativada |
| `403` | `company_id` de uma empresa de que a pessoa não participa (`NOT_A_MEMBER`). Nenhuma sessão é criada |

### `PUT /auth/company`

- **Objetivo:** trocar a empresa ativa sem sair da conta. Vale só para a sessão atual: os outros aparelhos continuam com a empresa que tinham.
- **Acesso:** logado.
- **Body:** `{ "company_id": 2 }`
- **Validações:** `company_id` obrigatório, inteiro maior que 0, de uma empresa de que a pessoa participa.

| Status | Quando |
|---|---|
| `200` | Empresa trocada. Retorna a conta, com a nova `active_company` |
| `400` | `company_id` faltando ou inválido, ou campo não aceito |
| `401` | Não há login válido |
| `403` | A pessoa não participa da empresa (`NOT_A_MEMBER`) |

### `POST /auth/logout`

- **Objetivo:** encerrar o login atual. Apaga a sessão no banco e limpa o cookie.
- **Acesso:** logado.
- **Entrada:** nenhuma.

| Status | Quando |
|---|---|
| `204` | Logout feito |
| `401` | Não há login válido |

## Empresas

Uma empresa é uma locadora, um clube ou uma loja que usa a STAYVILE ([ADR 0009](../adr/0009-multi-tenant-com-empresas.md)). Qualquer pessoa logada pode criar uma, e vira o primeiro admin dela.

Estas rotas não dependem da empresa ativa: a empresa vem do `id` no caminho. Quem não participa da empresa recebe `404`, como se ela não existisse. Quem participa, mas não é admin dela, recebe `403` ao tentar alterar.

Formato da empresa: `{ "id": 1, "name": "Locadora Pixel", "role": "admin", "created_at": "..." }`, em que `role` é o papel de quem está logado nela.

### `POST /companies`

- **Objetivo:** criar uma empresa. Quem cria vira `admin` dela, na mesma transação. A empresa ativa da sessão não muda sozinha: para trabalhar nela, use `PUT /auth/company`.
- **Acesso:** logado.
- **Body:** `{ "name": "Locadora Pixel" }`
- **Validações:** `name` obrigatório, sem só espaços, até 100 caracteres, gravado sem espaços nas pontas.

| Status | Quando |
|---|---|
| `201` | Empresa criada. Retorna a empresa, com `role = admin` |
| `400` | `name` faltando ou inválido, ou campo não aceito |
| `401` | Não há login válido |

### `GET /companies`

- **Objetivo:** listar as empresas de que a pessoa participa, com o papel em cada uma. É a lista que a página mostra para escolher a empresa ativa.
- **Acesso:** logado.
- **Resposta:** `{ "data": [...] }`, em ordem de nome. Sem paginação: são poucas por pessoa. Empresas desativadas e vínculos encerrados não aparecem.

| Status | Quando |
|---|---|
| `200` | Retorna a lista (pode ser vazia) |
| `401` | Não há login válido |

### `GET /companies/:id`

- **Objetivo:** ver uma empresa.
- **Acesso:** logado, membro da empresa.

| Status | Quando |
|---|---|
| `200` | Retorna a empresa |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `404` | A empresa não existe, está desativada ou a pessoa não participa dela |

### `PATCH /companies/:id`

- **Objetivo:** renomear a empresa.
- **Acesso:** logado, admin da empresa.
- **Body:** `{ "name": "Pixel Games" }`, com as mesmas regras do `POST /companies`.

| Status | Quando |
|---|---|
| `200` | Empresa renomeada. Retorna a empresa |
| `400` | `id` ou `name` inválido, ou campo não aceito |
| `401` | Não há login válido |
| `403` | A pessoa participa, mas não é admin |
| `404` | A empresa não existe, está desativada ou a pessoa não participa dela |

### `DELETE /companies/:id`

- **Objetivo:** desativar a empresa. Preenche `deleted_at` e retira todos os anúncios dela. O histórico de aluguéis e compras fica. As sessões que estavam com ela ativa continuam logadas, sem empresa ativa.
- **Acesso:** logado, admin da empresa.
- **Validações:** não desativa empresa com aluguel em aberto.

| Status | Quando |
|---|---|
| `204` | Empresa desativada |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `403` | A pessoa participa, mas não é admin |
| `404` | A empresa não existe, já está desativada ou a pessoa não participa dela |
| `409` | A empresa tem aluguel em aberto (`HAS_OPEN_LOAN`) |

## Membros da empresa

É a relação entre usuários e empresas (`company_users`), sempre na **empresa ativa** da sessão. Um membro é identificado pelo `id` da conta (`user_id`).

Formato do membro:

```json
{ "user_id": 7, "name": "Ana Souza", "email": "ana@email.com", "role": "admin", "is_suspended": false, "joined_at": "..." }
```

**A empresa nunca fica sem admin:** o admin não tira o próprio papel, e o último admin não sai.

### `GET /members`

- **Objetivo:** listar os membros da empresa ativa.
- **Acesso:** admin.
- **Query:**
  - `search` (opcional): busca em `name` e `email`.
  - `role` (opcional): `member` ou `admin`.
  - `page` e `limit`.
- **Validações:** `role`, se enviado, só aceita `member` ou `admin`. Contas desativadas e vínculos encerrados não aparecem.

| Status | Quando |
|---|---|
| `200` | Retorna a lista paginada, em ordem de nome |
| `400` | Filtro com valor inválido |
| `401` | Não há login válido |
| `403` | Sem empresa ativa (`NO_ACTIVE_COMPANY`), ou não é admin dela |

### `POST /members`

- **Objetivo:** adicionar uma pessoa à empresa ativa.
- **Acesso:** admin.
- **Body:** `{ "email": "bruno@email.com", "role": "member" }`
- **Validações:**
  - `email`: obrigatório. Precisa ser de uma conta ativa: a pessoa cria a conta antes, em `POST /users`.
  - `role`: opcional, `member` (padrão) ou `admin`.
  - Quem já saiu da empresa antes volta com o papel novo (o mesmo vínculo é reaproveitado).

| Status | Quando |
|---|---|
| `201` | Pessoa adicionada. Retorna o membro |
| `400` | `email` ou `role` inválido, ou campo não aceito |
| `401` | Não há login válido |
| `403` | Sem empresa ativa, ou não é admin dela |
| `404` | Não existe conta ativa com esse e-mail |
| `409` | A pessoa já participa da empresa (`ALREADY_MEMBER`) |

### `GET /members/:user_id`

- **Objetivo:** ver um membro da empresa ativa.
- **Acesso:** dono (o próprio membro) ou admin.

| Status | Quando |
|---|---|
| `200` | Retorna o membro |
| `400` | `user_id` com formato inválido |
| `401` | Não há login válido |
| `403` | Sem empresa ativa, ou um membro tentando ver outro |
| `404` | A pessoa não participa da empresa ativa |

### `PATCH /members/:user_id`

- **Objetivo:** mudar o papel de um membro na empresa ativa. O papel novo vale na hora, inclusive nas sessões abertas dele.
- **Acesso:** admin.
- **Body:** `{ "role": "admin" }`
- **Validações:** `role` obrigatório, `member` ou `admin`. O admin não pode tirar o próprio papel de admin.

| Status | Quando |
|---|---|
| `200` | Papel alterado. Retorna o membro |
| `400` | `user_id` ou `role` inválido, ou campo não aceito |
| `401` | Não há login válido |
| `403` | Sem empresa ativa, não é admin, ou admin tirando o próprio papel de admin |
| `404` | A pessoa não participa da empresa ativa |

### `DELETE /members/:user_id`

- **Objetivo:** remover um membro da empresa ativa, ou sair dela (quando o `user_id` é o da própria pessoa). Preenche `company_users.deleted_at` e retira os anúncios da pessoa **nesta empresa**. As sessões dela que estavam nesta empresa continuam logadas, sem empresa ativa. A conta e as outras empresas não mudam.
- **Acesso:** dono (sair) ou admin (remover).
- **Validações (só nesta empresa):**
  - O último admin não sai.
  - Não remove quem tem aluguel em aberto.
  - Não remove quem anuncia jogo que está alugado agora por outra pessoa.

| Status | Quando |
|---|---|
| `204` | Membro removido |
| `400` | `user_id` com formato inválido |
| `401` | Não há login válido |
| `403` | Sem empresa ativa, ou um membro tentando remover outro |
| `404` | A pessoa não participa da empresa ativa |
| `409` | Último admin (`LAST_ADMIN`), aluguel em aberto (`HAS_OPEN_LOAN`) ou jogo alugado agora (`GAME_CURRENTLY_LOANED`) |

## Obras (jogos)

**Só um admin da empresa ativa anuncia jogos** (decisão de 13/12/2026; antes, qualquer membro anunciava). O dono do anúncio é sempre o usuário logado que fez o cadastro (`owner_id`), e só ele ou um admin da empresa pode alterar ou retirar o anúncio. Quem anunciou como admin e depois virou membro continua dono dos anúncios que fez. Cada empresa tem a sua vitrine: os jogos de uma empresa não aparecem nas outras.

Os dados de catálogo do jogo (`name`, `released_at`, `cover_url` e gêneros) vêm do RAWG, buscados pelo backend. O body só traz o que é do anúncio: os preços de aluguel e de venda e, se quiser, a descrição em português. Sem descrição, vale a do RAWG (`description_raw`, que vem em inglês). Isso evita ficha com nome digitado errado e mantém a chave do RAWG fora do frontend. A única exceção é a capa: o dono pode enviar a própria, que substitui a do RAWG ([`PUT /games/:id/cover`](#put-gamesidcover)).

Formato do **jogo**, usado em todas as rotas de `/games`:

```json
{
  "id": 1,
  "rawg_id": 9767,
  "name": "Hollow Knight",
  "released_at": "2017-02-23",
  "cover_url": "https://media.rawg.io/media/games/4cf/...jpg",
  "description": "Explore Hallownest, um reino de insetos em ruínas...",
  "rental_price": 9.9,
  "sale_price": 79.9,
  "owner": { "id": 2, "name": "Dani" },
  "genres": [{ "id": 1, "name": "Ação" }, { "id": 2, "name": "Indie" }],
  "created_at": "2026-12-04T14:12:50.000Z"
}
```

`released_at`, `cover_url` e `description` podem vir `null` quando o RAWG não tem o dado (a descrição também, quando o dono a apaga). A descrição tem até 5.000 caracteres, em texto puro com quebras de linha (`\n`). Os preços vão como número, ou `null` quando a modalidade não é oferecida.

**Regras de preço**, que valem no cadastro e na alteração:

- `rental_price` é o valor do aluguel **por mês** (30 dias). `sale_price` é o valor da venda.
- Preço vazio (`null`) quer dizer que a modalidade não é oferecida.
- Pelo menos um dos dois precisa estar preenchido.
- Os preços preenchidos precisam ser números (não texto) maiores que 0, com até 2 casas decimais, e até 99.999.999,99.
- Com os dois preenchidos, `sale_price` precisa ser maior que `rental_price`.

### `GET /rawg/games`

- **Objetivo:** buscar jogos no RAWG pelo nome, para o admin escolher qual anunciar. O backend repassa a busca ao RAWG com a chave guardada no servidor.
- **Acesso:** admin (só admin anuncia).
- **Query:** `search` (obrigatório), `page` (padrão `1`). O RAWG devolve 20 jogos por página.
- **Validações:** `search` obrigatório, com 2 a 100 caracteres. `page` inteiro maior que 0. Outro parâmetro retorna `400`.
- **Resposta:** `{ "data": [...], "page": 1, "total": 16730 }`, em que `total` é quantos jogos o RAWG achou. Para cada jogo, `rawg_id`, `name`, `released_at`, `cover_url` e `already_listed` (se o usuário logado já anuncia esse jogo na empresa ativa, inclusive anúncio retirado: nos dois casos ele não pode anunciar de novo). Página depois da última volta lista vazia.

| Status | Quando |
|---|---|
| `200` | Retorna os resultados do RAWG (pode ser lista vazia) |
| `400` | `search` faltando, curto ou longo demais, ou `page` inválida |
| `401` | Não há login válido |
| `403` | Sem empresa ativa (`NO_ACTIVE_COMPANY`), ou membro que não é admin. O RAWG nem é chamado |
| `502` | O RAWG não respondeu ou respondeu com erro (`RAWG_UNAVAILABLE`) |

### `GET /games`

- **Objetivo:** listar os jogos anunciados na empresa ativa.
- **Acesso:** membro. Era pública antes das empresas: sem login, não há como saber de qual empresa é a vitrine.
- **Query:**
  - `search` (opcional): busca no nome.
  - `genre_id` (opcional): só jogos daquele gênero.
  - `offer` (opcional): `rental` mostra só jogos oferecidos para alugar; `sale`, só os oferecidos para vender.
  - `owner_id` (opcional): só os jogos de um dono.
  - `page` e `limit`.
- **Validações:** `genre_id` e `owner_id` precisam ser inteiros maiores que 0; `offer` só aceita `rental` ou `sale`. Anúncios retirados não aparecem.
- **Resposta:** lista paginada de jogos no [formato do jogo](#obras-jogos), em ordem de nome. Um `genre_id` ou `owner_id` que não existe na empresa só deixa a lista vazia.

| Status | Quando |
|---|---|
| `200` | Retorna a lista paginada |
| `400` | Filtro com valor inválido |
| `401` | Não há login válido |
| `403` | Sem empresa ativa (`NO_ACTIVE_COMPANY`) |

### `GET /games/ranking`

- **Objetivo:** o Top 10 da semana da empresa ativa, para o destaque da vitrine.
- **Acesso:** membro.
- **Query:** nenhuma. A semana é sempre os **últimos 7 dias**, contados pelo relógio do banco.
- **Regras:**
  - Conta **por anúncio** (o mesmo jogo anunciado por dois donos aparece separado).
  - `most_purchased`: compras (`purchases.purchased_at`) nos últimos 7 dias.
  - `most_rented`: inscrições de aluguel (`loans.loaned_at`) nos últimos 7 dias, pagas ou não.
  - Anúncio retirado não aparece. Até 10 por lista, do maior total para o menor; empate em ordem de nome.
- **Resposta:**

  ```json
  {
    "days": 7,
    "most_purchased": [
      {
        "position": 1,
        "total": 3,
        "game": { "id": 3, "name": "Celeste", "cover_url": "https://...", "rental_price": null, "sale_price": 59.9, "owner": { "id": 2, "name": "Dani" } }
      }
    ],
    "most_rented": []
  }
  ```

| Status | Quando |
|---|---|
| `200` | Retorna as duas listas (podem vir vazias) |
| `400` | Veio algum parâmetro na query |
| `401` | Não há login válido |
| `403` | Sem empresa ativa (`NO_ACTIVE_COMPANY`) |

### `GET /games/:id`

- **Objetivo:** ver a ficha completa de um jogo da empresa ativa.
- **Acesso:** membro.
- **Parâmetro:** `id` do jogo.
- **Resposta:** o jogo no [formato do jogo](#obras-jogos).

| Status | Quando |
|---|---|
| `200` | Retorna a ficha |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `403` | Sem empresa ativa (`NO_ACTIVE_COMPANY`) |
| `404` | Jogo não existe, o anúncio foi retirado ou é de outra empresa |

### `POST /games`

- **Objetivo:** anunciar um jogo a partir do RAWG.
- **Acesso:** admin da empresa ativa. O dono do anúncio é o usuário logado, e o jogo fica na empresa ativa.
- **Body:**

  ```json
  { "rawg_id": 9767, "rental_price": 9.90, "sale_price": 79.90, "description": "Explore Hallownest..." }
  ```

- **Validações:**
  - `rawg_id`: obrigatório, inteiro maior que 0, e precisa existir no RAWG.
  - `rental_price` e `sale_price`: seguem as [regras de preço](#obras-jogos). Quem não oferece uma modalidade envia `null` ou não envia o campo.
  - `description` (opcional): texto de até 5.000 caracteres, sem os espaços das pontas. Sem ela, vazia ou `null`, o anúncio usa a descrição do RAWG.
  - `owner_id` não é aceito: o dono é sempre quem está logado.
  - `name`, `released_at`, `cover_url` e gêneros não são aceitos: vêm do RAWG. A capa própria vai pela rota `PUT /games/:id/cover`.
  - O usuário não pode já anunciar esse `rawg_id` na empresa ativa, nem em anúncio retirado. Outro usuário, ou o mesmo usuário em outra empresa, pode anunciar o mesmo jogo.
- **O que o backend faz:**
  - Confere primeiro se o usuário já anuncia o jogo, para não chamar o RAWG à toa.
  - Busca a ficha no RAWG e grava o jogo com o dono, a empresa e os gêneros, numa transação.
  - O gênero é encontrado pelo `rawg_id`. Os 19 gêneros do RAWG já estão cadastrados, com nome em português, e o nome não muda. Se o RAWG trouxer um gênero novo, ele é cadastrado na hora com o nome em inglês.
  - Se dois anúncios do mesmo jogo chegarem ao mesmo tempo, o `UNIQUE (company_id, owner_id, rawg_id)` do banco barra o segundo, que recebe `409`.

| Status | Quando |
|---|---|
| `201` | Jogo anunciado. Retorna o jogo, com os gêneros |
| `400` | Campo obrigatório faltando, preço inválido, nenhum preço, venda menor ou igual ao aluguel, ou campo não aceito |
| `401` | Não há login válido |
| `403` | Sem empresa ativa (`NO_ACTIVE_COMPANY`), ou membro que não é admin. Nada é gravado e o RAWG nem é chamado |
| `404` | `rawg_id` não existe no RAWG |
| `409` | O usuário já anuncia esse jogo na empresa ativa (`GAME_ALREADY_LISTED`) |
| `502` | O RAWG não respondeu ou respondeu com erro (`RAWG_UNAVAILABLE`). Nada é gravado |

### `PATCH /games/:id`

- **Objetivo:** alterar os preços de aluguel e de venda e a descrição. Enviar `null` num preço deixa de oferecer aquela modalidade; na descrição, deixa o anúncio sem descrição.
- **Acesso:** dono do jogo ou admin.
- **Parâmetro:** `id` do jogo.
- **Body (opcionais, pelo menos um):** `rental_price`, `sale_price`, `description` (texto de até 5.000 caracteres, ou `null`).
- **Validações:**
  - O resultado final precisa seguir as [regras de preço](#obras-jogos), contando o preço que não foi enviado e continua como estava: pelo menos um preço preenchido e venda maior que aluguel.
  - Campos de catálogo, `rawg_id` e `owner_id` não são aceitos.
  - Mudar um preço não altera aluguéis e compras já feitos: cada aluguel guarda a mensalidade da inscrição, e cada compra guarda o valor pago.
  - Deixar de oferecer aluguel não encerra os aluguéis em aberto: eles seguem enquanto os meses forem pagos, até a devolução.

| Status | Quando |
|---|---|
| `200` | Jogo alterado. Retorna a ficha atualizada |
| `400` | Body vazio, preço inválido, os dois preços vazios, venda menor ou igual ao aluguel, ou campo não aceito |
| `401` | Não há login válido |
| `403` | Usuário logado não é o dono do jogo nem admin |
| `404` | Jogo não existe, o anúncio foi retirado ou é de outra empresa |

### `PUT /games/:id/genres`

- **Objetivo:** definir a lista de gêneros de um jogo. A lista enviada substitui a anterior. É a rota que mantém a relação N:N em `game_genres`.
- **Acesso:** dono do jogo ou admin.
- **Parâmetro:** `id` do jogo.
- **Body:**

  ```json
  { "genre_ids": [1, 2, 11] }
  ```

- **Validações:**
  - `genre_ids`: obrigatório, lista de ids inteiros, sem repetição. Lista vazia é aceita e deixa o jogo sem gênero.
  - Todos os gêneros da lista precisam existir.

| Status | Quando |
|---|---|
| `200` | Gêneros definidos. Retorna o jogo com a nova lista de gêneros |
| `400` | `genre_ids` faltando, fora do formato ou com repetição |
| `401` | Não há login válido |
| `403` | Usuário logado não é o dono do jogo nem admin |
| `404` | Jogo não existe ou é de outra empresa, ou algum gênero da lista não existe (a mensagem diz qual). Nesse caso nada muda |

### `PUT /games/:id/cover`

- **Objetivo:** enviar a capa do jogo. A capa enviada **substitui** a do RAWG em `cover_url`.
- **Situação:** fica para um PR separado, porque receber arquivo exige uma dependência nova e um volume no EasyPanel.
- **Acesso:** dono do jogo ou admin.
- **Parâmetro:** `id` do jogo.
- **Body:** `multipart/form-data` com o arquivo no campo `cover`.
- **Validações:**
  - Arquivo obrigatório, `.jpg`, `.jpeg`, `.png` ou `.webp`, de até 2 MB. O tipo é conferido pelo conteúdo do arquivo, não só pela extensão.
- **O que o backend faz:**
  - Salva o arquivo **numa pasta do servidor** (`uploads/covers/`), com um nome aleatório gerado pelo backend (`<aleatório>.<extensão>`), nunca o nome enviado.
  - Grava em `cover_url` o caminho público do arquivo (`/uploads/covers/<aleatório>.<extensão>`).
  - Se a capa anterior também era um arquivo enviado, apaga o arquivo antigo da pasta.
- A pasta `uploads/` fica fora do git. No EasyPanel, ela precisa de um volume, ou os arquivos somem a cada novo deploy.

| Status | Quando |
|---|---|
| `200` | Capa enviada. Retorna a ficha com o novo `cover_url` |
| `400` | Arquivo faltando, de tipo não aceito ou maior que 2 MB |
| `401` | Não há login válido |
| `403` | Usuário logado não é o dono do jogo nem admin |
| `404` | Jogo não existe ou o anúncio foi retirado |

### `DELETE /games/:id`

- **Objetivo:** retirar o anúncio. Preenche `deleted_at` e mantém o histórico de aluguéis e compras. Quem comprou continua com o jogo: a compra é vitalícia.
- **Acesso:** dono do jogo ou admin.
- **Parâmetro:** `id` do jogo.
- **Validações:** não retira jogo com aluguel em aberto.

| Status | Quando |
|---|---|
| `204` | Anúncio retirado |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `403` | Usuário logado não é o dono do jogo nem admin |
| `404` | Jogo não existe, o anúncio já foi retirado ou é de outra empresa |
| `409` | O jogo tem aluguel em aberto (`HAS_OPEN_LOAN`) |

## Categorias (gêneros)

Como os jogos, os gêneros vêm do RAWG (`rawg_id` é obrigatório e único). Os gêneros são **um catálogo único, igual para todas as empresas**, e não têm `company_id`. Os **19 gêneros do RAWG já estão cadastrados**, com o nome traduzido para português (lista em [`apps/api/db/README.md`](../../apps/api/db/README.md#gêneros)). Por enquanto só as rotas de consulta existem. Criar, renomear e excluir esperam o admin da plataforma (ver [Pendências](#pendências)).

### `GET /genres`

- **Objetivo:** listar os gêneros, por exemplo para montar o filtro da página.
- **Acesso:** pública.
- **Entrada:** nenhuma. Sem paginação, porque são poucos registros.
- **Resposta:** `{ "data": [{ "id": 1, "rawg_id": 4, "name": "Ação" }, ...] }`. A rota é pública e o catálogo é de todas as empresas, então ela não conta jogos: contar juntaria os anúncios de empresas diferentes. Os jogos de um gênero na empresa ativa ficam em `GET /games?genre_id=...`.

| Status | Quando |
|---|---|
| `200` | Retorna a lista, em ordem alfabética |

### `GET /genres/:id`

- **Objetivo:** ver um gênero. Os jogos do gênero ficam em `GET /games?genre_id=...`.
- **Acesso:** pública.
- **Parâmetro:** `id` do gênero.

| Status | Quando |
|---|---|
| `200` | Retorna o gênero (`id`, `rawg_id`, `name`) |
| `400` | `id` com formato inválido |
| `404` | Gênero não existe |

### `POST /genres`

- **Objetivo:** cadastrar um gênero do RAWG que ainda não veio junto com nenhum jogo.
- **Acesso:** admin da plataforma, que ainda não existe (ver [Pendências](#pendências)). O admin de uma empresa não altera o catálogo de todas.
- **Body:** `{ "rawg_id": 4 }`
- **Validações:**
  - `rawg_id`: obrigatório, inteiro maior que 0, e precisa existir no RAWG.
  - `name` não é aceito: vem do RAWG.
  - O `rawg_id` não pode já estar cadastrado.

| Status | Quando |
|---|---|
| `201` | Gênero cadastrado. Retorna o gênero |
| `400` | `rawg_id` faltando ou inválido, ou campo não aceito |
| `401` | Não há login válido |
| `403` | Usuário logado não é admin da plataforma |
| `404` | `rawg_id` não existe no RAWG |
| `409` | Gênero com esse `rawg_id` já cadastrado |
| `502` | O RAWG não respondeu ou respondeu com erro |

### `PATCH /genres/:id`

- **Objetivo:** mudar o nome exibido de um gênero, por exemplo para traduzir "Action" para "Ação".
- **Acesso:** admin da plataforma (pendente).
- **Parâmetro:** `id` do gênero.
- **Body:** `{ "name": "Ação" }`
- **Validações:** `name` obrigatório, sem só espaços, até 50 caracteres. `rawg_id` não pode ser alterado.

| Status | Quando |
|---|---|
| `200` | Gênero renomeado. Retorna o gênero |
| `400` | `name` faltando ou inválido, ou campo não aceito |
| `401` | Não há login válido |
| `403` | Usuário logado não é admin da plataforma |
| `404` | Gênero não existe |

### `DELETE /genres/:id`

- **Objetivo:** excluir um gênero. `genres` não tem `deleted_at`, então a exclusão é definitiva.
- **Acesso:** admin da plataforma (pendente).
- **Parâmetro:** `id` do gênero.
- **Validações:** não exclui gênero ligado a algum jogo. Primeiro é preciso tirar o gênero dos jogos com `PUT /games/:id/genres`.

| Status | Quando |
|---|---|
| `204` | Gênero excluído |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `403` | Usuário logado não é admin da plataforma |
| `404` | Gênero não existe |
| `409` | O gênero está ligado a pelo menos um jogo |

## Aluguéis (empréstimos)

O aluguel é uma **assinatura mensal** ([ADR 0005](../adr/0005-aluguel-como-assinatura-mensal.md)). O usuário se inscreve, o dono do jogo ou um admin da empresa registra o pagamento de cada mês, e o jogo fica com o usuário enquanto os meses forem pagos. Tudo acontece dentro da empresa ativa: o jogo, quem aluga e quem marca o pagamento são da mesma empresa, e o banco recusa a mistura ([ADR 0009](../adr/0009-multi-tenant-com-empresas.md)).

Formato do **aluguel**, usado em todas as rotas de `/loans`:

```json
{
  "id": 3,
  "status": "active",
  "game": { "id": 2, "name": "Stardew Valley" },
  "user": { "id": 4, "name": "Carla" },
  "owner": { "id": 2, "name": "Dani" },
  "rental_price": 7.5,
  "loaned_at": "2026-11-29T12:24:58.000Z",
  "returned_at": null,
  "months_paid": 1,
  "paid_until": "2026-12-29T12:24:58.000Z",
  "renewal_deadline": "2026-12-26T12:24:58.000Z"
}
```

`user` é quem alugou, e `owner` é o dono do jogo. `status`, `months_paid`, `paid_until` e `renewal_deadline` vêm da view `loans_status`. Sem mês pago, `months_paid` é `0`, e `paid_until` e `renewal_deadline` são `null`.

Não existe rota para apagar ou editar aluguel nem pagamento. Como diz a modelagem, isso é histórico: um lançamento errado se corrige com a devolução ou com um novo registro.

### Regras dos aluguéis

- **Inscrição:** o aluguel nasce `pending_payment` e ainda não dá acesso ao jogo. Conta como "alugado com sucesso" quando o 1º mês é pago.
- **Mensalidade:** é o `rental_price` do jogo no dia da inscrição, copiado para o aluguel. Mudar o preço do jogo depois não muda os aluguéis em andamento.
- **Meses de 30 dias:** o 1º mês começa quando é pago. Cada mês seguinte começa no vencimento do anterior, mesmo que seja pago antes ou depois.
- **Quem registra o pagamento:** o dono do jogo ou um admin. Quem alugou não marca o próprio pagamento.
- **Prazo para decidir:** até **3 dias antes do vencimento** do mês pago (`renewal_deadline`), o usuário precisa pagar o mês seguinte ou devolver o jogo.
- **Pagamento em atraso:** chegou o prazo sem o mês seguinte pago e sem devolução, o aluguel fica `payment_overdue`.
- **Suspensão (por empresa):** enquanto tiver algum aluguel `payment_overdue` numa empresa, o usuário fica suspenso nela e não pode alugar nem comprar nenhum jogo, **nem comprar o próprio jogo do aluguel em atraso**. Ele continua podendo entrar, consultar, ver os próprios aluguéis, pagar e devolver. A suspensão só acaba quando o mês é pago ou o jogo é devolvido. Nas outras empresas ele continua alugando e comprando normalmente.
- **Só jogo oferecido para aluguel:** o jogo precisa ter `rental_price` preenchido.
- **Um aluguel em aberto por jogo:** o usuário só pode ter uma inscrição em aberto de cada jogo, inclusive pendente. Depois de devolver, pode alugar o mesmo jogo de novo.
- **Sem limite de cópias nem de aluguéis por mês:** os jogos são digitais.
- **Quem comprou não aluga:** se o usuário já comprou o jogo, ele já é dele.
- **O dono não aluga o próprio jogo.**
- O status do aluguel e a suspensão do usuário são **calculados**, não gravados. O banco tem a view `loans_status` com essa conta.

| Status | Quando |
|---|---|
| `pending_payment` | Inscrito, nenhum mês pago, não encerrado |
| `active` | Tem mês pago e ainda não chegou o prazo (vencimento − 3 dias) |
| `payment_overdue` | Chegou o prazo sem o mês seguinte pago e sem devolução |
| `returned` | Devolvido, cancelado ou convertido em compra |

### `POST /loans`

- **Objetivo:** inscrever-se no aluguel de um jogo.
- **Acesso:** membro. O membro se inscreve para si mesmo. O admin da empresa pode registrar para qualquer membro dela.
- **Body:**

  ```json
  { "game_id": 3, "user_id": 7 }
  ```

- **Validações:**
  - `game_id`: obrigatório, id de um jogo anunciado na empresa ativa.
  - `user_id`: opcional. Se não vier, a inscrição é do usuário logado. Membro só pode enviar o próprio `id`. O admin só pode enviar o de um membro da empresa ativa.
  - O jogo precisa ser oferecido para aluguel (`rental_price` preenchido).
  - **O usuário não pode estar suspenso.**
  - **O usuário não pode ter outro aluguel em aberto do mesmo jogo**, nem pendente.
  - **O usuário não pode já ter comprado o jogo.**
  - **O usuário não pode ser o dono do jogo.**
  - As regras valem também quando é um admin que registra para o usuário.
  - `loaned_at`, `returned_at` e `rental_price` não são aceitos. O backend grava `loaned_at` com a hora atual e copia `rental_price` do jogo.

| Status | Quando |
|---|---|
| `201` | Inscrição feita. Retorna o aluguel com `status = pending_payment` |
| `400` | Campo obrigatório faltando ou campo não aceito |
| `401` | Não há login válido |
| `403` | Membro tentando inscrever outro usuário, ou usuário suspenso (`code: USER_SUSPENDED`) |
| `404` | Jogo ou usuário não existe, está desativado ou não é da empresa ativa |
| `409` | O jogo não é oferecido para aluguel (`code: RENTAL_NOT_OFFERED`), o usuário já tem aluguel em aberto desse jogo (`code: GAME_ALREADY_LOANED`), já comprou o jogo (`code: GAME_ALREADY_OWNED`) ou é o dono dele (`code: OWN_GAME`) |

### `GET /loans`

- **Objetivo:** listar aluguéis. É a rota da carteira de quem aluga e do controle de quem anuncia.
- **Acesso:** membro. O membro vê os aluguéis que fez e os dos jogos que anuncia, na empresa ativa. O admin vê todos os da empresa ativa.
- **Query:**
  - `status` (opcional): `pending_payment`, `active`, `payment_overdue` ou `returned`. Pagamentos em atraso = `?status=payment_overdue`.
  - `user_id` (opcional, só admin).
  - `game_id` (opcional).
  - `page` e `limit`.
- **Validações:** `status` só aceita os quatro valores. `user_id` e `game_id` precisam ser inteiros maiores que 0.
- **Resposta:** cada aluguel com `status`, `months_paid`, `paid_until` (vencimento do último mês pago) e `renewal_deadline` (prazo para pagar ou devolver), todos calculados, e com o nome do jogo e do usuário. Ordem: `loaned_at` do mais recente para o mais antigo.

| Status | Quando |
|---|---|
| `200` | Retorna a lista paginada |
| `400` | Filtro com valor inválido |
| `401` | Não há login válido |
| `403` | Membro filtrando por `user_id` de outro usuário |

### `GET /loans/:id`

- **Objetivo:** ver um aluguel.
- **Acesso:** quem alugou, o dono do jogo ou admin.
- **Parâmetro:** `id` do aluguel.

| Status | Quando |
|---|---|
| `200` | Retorna o aluguel com os campos calculados |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `403` | Membro que não alugou nem é dono do jogo |
| `404` | Aluguel não existe ou é de outra empresa |

### `POST /loans/:id/payments`

- **Objetivo:** registrar o pagamento do próximo mês do aluguel.
- **Acesso:** dono do jogo ou admin. Quem alugou não marca o próprio pagamento.
- **Parâmetro:** `id` do aluguel.
- **Entrada:** nenhuma no body.
- **Validações:**
  - O aluguel não pode estar encerrado (`returned`).
  - Não registra um mês novo enquanto houver outro mês pago que ainda não começou. Ou seja, dá para pagar no máximo um mês adiantado.
- **O que o backend faz:** numa transação, com a linha do aluguel travada (`SELECT ... FOR UPDATE`, para dois pagamentos ao mesmo tempo esperarem um pelo outro), grava o mês seguinte (`period_number` = último + 1) com `amount` = mensalidade do aluguel, `paid_at` = agora e `marked_by` = usuário logado. O início do mês (`period_start`) é a hora do pagamento, no 1º mês, ou o vencimento do mês anterior, nos seguintes. O banco calcula o vencimento (+30 dias).
- Se o aluguel estava `payment_overdue`, ele volta a `active` e, se era o único, a suspensão acaba na hora.

| Status | Quando |
|---|---|
| `201` | Pagamento registrado. Retorna `{ "payment": {...}, "loan": {...} }`: o mês pago (no formato do `GET /loans/:id/payments`) e o aluguel atualizado |
| `400` | `id` com formato inválido ou body enviado |
| `401` | Não há login válido |
| `403` | Usuário logado não é o dono do jogo nem admin (inclusive quem alugou) |
| `404` | Aluguel não existe ou é de outra empresa |
| `409` | Aluguel encerrado (`code: LOAN_CLOSED`) ou já existe um mês pago que ainda não começou (`code: ALREADY_PAID_AHEAD`) |

### `GET /loans/:id/payments`

- **Objetivo:** listar os meses pagos de um aluguel.
- **Acesso:** quem alugou, o dono do jogo ou admin.
- **Parâmetro:** `id` do aluguel.
- **Resposta:** `{ "data": [...] }`. Cada mês com `id`, `period_number`, `period_start`, `period_end`, `amount`, `paid_at` e quem marcou (`marked_by`: `id` e `name`). Ordem: do 1º mês para o último.

| Status | Quando |
|---|---|
| `200` | Retorna a lista |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `403` | Membro que não alugou nem é dono do jogo |
| `404` | Aluguel não existe ou é de outra empresa |

### `POST /loans/:id/return`

- **Objetivo:** devolver o jogo ou cancelar uma inscrição ainda não paga. Grava `returned_at` com a hora atual e encerra o aluguel.
- **Acesso:** quem alugou ou admin.
- **Parâmetro:** `id` do aluguel.
- **Entrada:** nenhuma no body.
- **Validações:** o aluguel não pode já estar encerrado (devolvido, cancelado ou convertido em compra).
- **Efeitos:**
  - O acesso ao jogo acaba na hora. O mês já pago não é devolvido, porque reembolso está fora do MVP.
  - Se o aluguel estava `payment_overdue` e era o único, a suspensão acaba na hora.

| Status | Quando |
|---|---|
| `200` | Devolução registrada. Retorna o aluguel com `status = returned` |
| `400` | `id` com formato inválido ou body enviado |
| `401` | Não há login válido |
| `403` | Membro tentando devolver aluguel de outro usuário (o dono do jogo também não devolve) |
| `404` | Aluguel não existe ou é de outra empresa |
| `409` | Aluguel já encerrado (`LOAN_CLOSED`) |

## Compras

A compra é vitalícia: o jogo fica com o comprador para sempre, mesmo que o dono retire o anúncio depois.

Formato da **compra**: `{ "id", "game": { "id", "name" }, "user": { "id", "name" }, "owner": { "id", "name" }, "sale_price", "loan_id", "purchased_at" }`, em que `user` é quem comprou e `loan_id` é o aluguel que a compra encerrou (ou `null`, na compra direta). Não existe rota para apagar ou editar compra. Reembolso fica fora do MVP.

### Regras das compras

- **Só jogo oferecido para venda:** o jogo precisa ter `sale_price` preenchido.
- **Uma compra por jogo:** cada usuário compra um jogo uma única vez.
- **O dono não compra o próprio jogo.**
- **Usuário suspenso não compra nenhum jogo**, nem o próprio jogo do aluguel em atraso. Para sair da suspensão, ele precisa pagar o mês ou devolver (ver [Regras dos aluguéis](#regras-dos-aluguéis)).
- **Alugou e depois comprou:** se o usuário tem aluguel em aberto do jogo, a compra encerra o aluguel (`returned_at` com a hora da compra) e guarda o `loan_id` dele. Nenhum mês novo é cobrado.

### `POST /purchases`

- **Objetivo:** comprar um jogo.
- **Acesso:** membro. O membro compra para si mesmo. O admin da empresa pode registrar para qualquer membro dela.
- **Body:**

  ```json
  { "game_id": 1, "user_id": 7 }
  ```

- **Validações:**
  - `game_id`: obrigatório, id de um jogo anunciado na empresa ativa.
  - `user_id`: opcional. Se não vier, a compra é do usuário logado. Membro só pode enviar o próprio `id`. O admin só pode enviar o de um membro da empresa ativa.
  - O jogo precisa ser oferecido para venda (`sale_price` preenchido).
  - **O usuário não pode estar suspenso.**
  - **O usuário não pode já ter comprado o jogo.**
  - **O usuário não pode ser o dono do jogo.**
  - `purchased_at`, `sale_price` e `loan_id` não são aceitos. O backend grava `purchased_at` com a hora atual, copia `sale_price` do jogo e, se houver aluguel em aberto desse jogo para o usuário, encerra o aluguel e preenche `loan_id`. As duas coisas vão numa transação: se a compra falhar, o aluguel continua aberto.

| Status | Quando |
|---|---|
| `201` | Compra registrada. Retorna a compra (com `loan_id`, se ela encerrou um aluguel) |
| `400` | Campo obrigatório faltando ou campo não aceito |
| `401` | Não há login válido |
| `403` | Membro tentando registrar compra para outro usuário, ou usuário suspenso por pagamento em atraso (`code: USER_SUSPENDED`) |
| `404` | Jogo ou usuário não existe, está desativado ou não é da empresa ativa |
| `409` | O jogo não é oferecido para venda (`code: SALE_NOT_OFFERED`), o usuário já comprou o jogo (`code: GAME_ALREADY_OWNED`) ou é o dono dele (`code: OWN_GAME`) |

### `GET /purchases`

- **Objetivo:** listar compras. É a rota da "minha biblioteca" de quem compra e das vendas de quem anuncia.
- **Acesso:** membro. O membro vê as compras que fez e as dos jogos que anuncia, na empresa ativa. O admin vê todas as da empresa ativa.
- **Query:**
  - `user_id` (opcional, só admin).
  - `game_id` (opcional).
  - `page` e `limit`.
- **Validações:** `user_id` e `game_id` precisam ser inteiros maiores que 0.
- **Resposta:** cada compra com o nome do jogo e do comprador. Ordem: `purchased_at` da mais recente para a mais antiga.

| Status | Quando |
|---|---|
| `200` | Retorna a lista paginada |
| `400` | Filtro com valor inválido |
| `401` | Não há login válido |
| `403` | Membro filtrando por `user_id` de outro usuário |

### `GET /purchases/:id`

- **Objetivo:** ver uma compra.
- **Acesso:** quem comprou, o dono do jogo ou admin.
- **Parâmetro:** `id` da compra.

| Status | Quando |
|---|---|
| `200` | Retorna a compra |
| `400` | `id` com formato inválido |
| `401` | Não há login válido |
| `403` | Membro que não comprou nem é dono do jogo |
| `404` | Compra não existe ou é de outra empresa |

## Fora do escopo do MVP

### Pagamento e repasse ao dono

As rotas registram o aluguel, os meses pagos e a compra, mas não cobram nada: o pagamento de cada mês é só **marcado** pelo dono do jogo ou por um admin. A cobrança de verdade (cartão, Pix), o repasse do valor ao dono, a comissão da plataforma e o reembolso ficam para depois do MVP.

## Pendências

- **Admin da plataforma:** o `admin` agora é por empresa, e ainda não existe um papel acima das empresas. Os gêneros são de todas as empresas, então criar, renomear e excluir gênero pelas rotas próprias fica esperando esse papel. Até lá, os 19 gêneros vêm do seed, e os novos do RAWG são criados sozinhos quando alguém anuncia um jogo.
- **Convite para a empresa:** `POST /members` adiciona pelo e-mail de uma conta que já existe, sem a pessoa aceitar. A resposta `404` também mostra a um admin se um e-mail tem conta. Um convite com aceite fica para depois do MVP.
- **Capa enviada pelo dono** (`PUT /games/:id/cover`): fica para um PR separado, com a dependência de upload e o volume no EasyPanel. Até lá, a capa é sempre a do RAWG.
- **Reativação:** não há rota para reativar conta desativada, empresa desativada ou anúncio retirado. Por causa do `rawg_id` único por dono, quem retirou um anúncio não pode anunciar o mesmo jogo de novo.
- **Tamanhos de campo:** os limites de caracteres (nome até 100, e-mail até 150, senha com no mínimo 8, gênero até 50) são uma sugestão inicial.
- **Limite de tentativas de login:** ainda não existe. O custo do hash deixa o ataque de força bruta mais lento, mas um limite por IP ou por conta fica para depois do MVP ([ADR 0007](../adr/0007-hash-de-senha-com-scrypt.md)).
- **Resolvidas em 04/12/2026:** empresas e vínculo entre usuários e empresas, com o papel por empresa e a empresa ativa na sessão ([ADR 0009](../adr/0009-multi-tenant-com-empresas.md)), e chaves inteiras no lugar do UUID ([ADR 0008](../adr/0008-chaves-inteiras-com-auto-increment.md)), depois da avaliação de 03/12/2026.
- **Resolvidas em 02/12/2026:** ADR da autenticação (ADR 0004), ADR do marketplace (ADR 0003), duração da sessão (3h fixas), suspensão (passa a ser por falta de pagamento, ADR 0005; o suspenso não compra nem o próprio jogo do aluguel em atraso) e capa enviada pelo dono (pasta no servidor, substitui a do RAWG).
