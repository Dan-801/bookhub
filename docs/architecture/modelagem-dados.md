# Modelagem de dados

Pseudo-modelagem inicial do banco da STAYVILE, a biblioteca digital de jogos do projeto BookHub.

O objetivo é ter o core do banco desenhado antes da primeira migration: quais entidades existem, como se relacionam e quais campos são obrigatórios.

O banco é **MySQL 8.4** ([ADR 0002](../adr/0002-mysql-como-banco.md)). O SQL que cria as tabelas está em [`apps/api/db/schema.sql`](../../apps/api/db/schema.sql). Nas tabelas abaixo, `id` vira `INT UNSIGNED AUTO_INCREMENT` ([ADR 0008](../adr/0008-chaves-inteiras-com-auto-increment.md)), as FKs viram `INT UNSIGNED` e `texto` vira `VARCHAR` com tamanho definido no schema.

O sistema é **multi-tenant** ([ADR 0009](../adr/0009-multi-tenant-com-empresas.md)): todas as empresas ficam no mesmo banco, e as tabelas de dados levam `company_id`. A conta (`users`) é da pessoa e o catálogo de gêneros (`genres`) é de todas as empresas, então essas duas não têm `company_id`.

A STAYVILE funciona como um marketplace: qualquer usuário pode anunciar os próprios jogos e escolher se oferece cada um para **alugar** (assinatura mensal, ver [ADR 0005](../adr/0005-aluguel-como-assinatura-mensal.md)), para **vender** (valor maior, o jogo fica com o comprador para sempre) ou as duas coisas. Os jogos são digitais, então não há controle de cópias.

No texto, aluguel e empréstimo são a mesma coisa. A tabela continua se chamando `loans`.

## Visão geral

| Tabela | O que guarda | Tem `company_id`? |
|---|---|---|
| `companies` | Empresa (tenant): uma locadora, um clube ou uma loja que usa a plataforma | É a própria empresa |
| `users` | Conta da pessoa, que pode participar de várias empresas | Não |
| `company_users` | Vínculo N:N entre pessoas e empresas, com o papel (`member` ou `admin`) em cada uma | Sim |
| `sessions` | Sessões de login abertas, uma por aparelho/navegador, com a empresa ativa | Sim (a empresa ativa, pode ser vazia) |
| `games` | Jogo anunciado por um membro: ficha do RAWG e preços de aluguel e venda | Sim |
| `loans` | Cada inscrição de aluguel: quem alugou, qual jogo, mensalidade e devolução | Sim |
| `loan_payments` | Cada mês pago de um aluguel: período, valor e quem marcou o pagamento | Sim |
| `purchases` | Cada compra: quem comprou, qual jogo e por quanto | Sim |
| `genres` | Gêneros de jogo vindos do RAWG (os 19, com nome em português) | Não (catálogo de todas) |
| `game_genres` | Liga jogos e gêneros (tabela de junção) | Não (o jogo já tem) |

## Relacionamentos

| Relação | Tipo | Como funciona |
|---|---|---|
| `users` ↔ `companies` | N:N | Uma pessoa participa de várias empresas e uma empresa tem várias pessoas, ligadas pela `company_users`, com o papel de cada pessoa em cada empresa |
| `users` → `sessions` | 1:N | Um usuário pode estar logado em vários aparelhos; cada sessão é de um único usuário |
| `company_users` → `sessions` | 1:N | A empresa ativa da sessão (`company_id`) precisa ser uma empresa da pessoa |
| `company_users` → `games` | 1:N | Um membro pode anunciar vários jogos na empresa; cada jogo tem um único dono (`owner_id`) e é de uma única empresa |
| `company_users` → `loans` | 1:N | Um membro pode ter vários aluguéis na empresa; cada aluguel é de um único membro |
| `games` → `loans` | 1:N | Um jogo pode ser alugado várias vezes; cada aluguel é de um único jogo, da mesma empresa |
| `company_users` → `purchases` | 1:N | Um membro pode comprar vários jogos na empresa; cada compra é de um único membro |
| `games` → `purchases` | 1:N | Um jogo pode ser vendido para várias pessoas; cada compra é de um único jogo, da mesma empresa |
| `loans` → `loan_payments` | 1:N | Um aluguel tem um registro por mês pago; cada mês é de um único aluguel |
| `company_users` → `loan_payments` | 1:N | Quem marcou o pagamento (`marked_by`): o dono do jogo ou um admin da empresa |
| `loans` → `purchases` | 1:0..1 | Quando quem está alugando compra o jogo, a compra aponta para o aluguel que ela encerrou |
| `games` ↔ `genres` | N:N | Um jogo tem vários gêneros e um gênero tem vários jogos, ligados pela `game_genres` |

```
companies 1 ──── N company_users N ──── 1 users     (papel por empresa)
users     1 ──── N sessions                         (login guardado no banco, com a empresa ativa)
company_users 1 ──── N games                        (dono do anúncio: company_id + owner_id)
company_users 1 ──── N loans      N ──── 1 games    (mesma empresa)
company_users 1 ──── N purchases  N ──── 1 games    (mesma empresa)
loans 1 ──── N loan_payments                        (um por mês pago)
loans 1 ──── 0..1 purchases                         (loan_id, quando o aluguel vira compra)
games N ──── N genres                               (via game_genres; gêneros de todas as empresas)
```

**FKs compostas (multi-tenant).** As FKs entre tabelas de dados levam o `company_id` junto, para que o banco recuse dados misturados entre empresas:

- quem anuncia, aluga, compra ou marca pagamento: `(company_id, user_id)` → `company_users (company_id, user_id)`. Só um membro da empresa age nela;
- o jogo de um aluguel ou de uma compra: `(company_id, game_id)` → `games (company_id, id)`. O jogo é da mesma empresa;
- o aluguel de um pagamento ou de uma compra: `(company_id, loan_id)` → `loans (company_id, id)`.

Para isso, `games` e `loans` têm `UNIQUE (company_id, id)`: o `id` sozinho já é único, mas a FK composta precisa de uma chave com as duas colunas. Os casos de erro estão no [`testes.sql`](../../apps/api/db/testes.sql) (B4 a B7).

## Tabelas

Legenda: **PK** chave primária · **FK** chave estrangeira · **UQ** valor único · **Obrig.** campo obrigatório (NOT NULL).

### companies

Empresa (tenant): uma locadora, um clube ou uma loja que usa a STAYVILE.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `name` | texto | Sim | Não pode ser vazio |
| `created_at` | data/hora | Sim | |
| `updated_at` | data/hora | Sim | |
| `deleted_at` | data/hora | Não | Preenchido quando a empresa é desativada |

### users

Conta da pessoa. Não pertence a uma empresa: o vínculo e o papel ficam em `company_users`.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `name` | texto | Sim | |
| `email` | texto | Sim | UQ no sistema todo, usado no login |
| `password_hash` | texto | Sim | Guarda só o hash, nunca a senha |
| `created_at` | data/hora | Sim | |
| `updated_at` | data/hora | Sim | |
| `deleted_at` | data/hora | Não | Preenchido quando a conta é desativada |

`users` não tem mais `role`: o papel é por empresa (avaliação de 03/12/2026, [ADR 0009](../adr/0009-multi-tenant-com-empresas.md)).

### company_users

Vínculo N:N entre pessoas e empresas, com o papel da pessoa em cada empresa.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `company_id` | inteiro | Sim | FK `company_id → companies.id` |
| `user_id` | inteiro | Sim | FK `user_id → users.id` |
| `role` | texto | Sim | `member` ou `admin`, padrão `member` |
| `created_at` | data/hora | Sim | Quando a pessoa entrou (ou voltou) para a empresa |
| `updated_at` | data/hora | Sim | |
| `deleted_at` | data/hora | Não | Preenchido quando a pessoa sai ou é removida da empresa |

UQ (`company_id`, `user_id`): uma pessoa tem um vínculo só com cada empresa. É para essa chave que apontam as FKs compostas das outras tabelas. Quem sai e volta reaproveita a mesma linha (`deleted_at` volta a vazio).

A empresa nunca fica sem admin: a API não deixa o último admin sair nem tirar o próprio papel.

### sessions

Sessão de login guardada no banco ([ADR 0004](../adr/0004-autenticacao-sessao-no-banco.md)). O cookie leva um token aleatório gerado pela API; o banco guarda só o hash dele.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `user_id` | inteiro | Sim | FK `user_id → users.id`. Apagar o usuário apaga as sessões (`ON DELETE CASCADE`) |
| `company_id` | inteiro | Não | Empresa ativa. FK (`company_id`, `user_id`) → `company_users`: precisa ser uma empresa da pessoa. Vazio = logado sem empresa escolhida |
| `token_hash` | texto (64) | Sim | UQ. SHA-256 do token do cookie |
| `created_at` | data/hora | Sim | |
| `expires_at` | data/hora | Sim | Sempre 3 horas depois de `created_at`. Coluna gerada pelo banco, não se grava |

Logout e troca de senha apagam as linhas da sessão. Não há `deleted_at`. Sair de uma empresa, ou ela ser desativada, só esvazia o `company_id` das sessões que estavam nela.

### games

Jogo anunciado por um membro, dentro de uma empresa. Os dados de catálogo vêm do RAWG; o dono define os preços.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `company_id` | inteiro | Sim | FK `company_id → companies.id` |
| `owner_id` | inteiro | Sim | Quem anunciou. FK (`company_id`, `owner_id`) → `company_users`: o dono é membro da empresa |
| `rawg_id` | inteiro | Sim | UQ junto com `company_id` e `owner_id`: o mesmo dono não anuncia o mesmo jogo duas vezes na mesma empresa |
| `name` | texto | Sim | |
| `released_at` | data | Não | Nem todo jogo do RAWG tem data |
| `cover_url` | texto | Não | Capa do RAWG, ou a enviada pelo dono, que substitui a do RAWG (arquivo em `uploads/covers/` no servidor) |
| `description` | texto longo (`TEXT`) | Não | Descrição do anúncio, até 5.000 caracteres: a que o admin escreveu em português ou, sem ela, a do RAWG (em inglês). Desde 13/12/2026 ([ADR 0011](../adr/0011-so-admin-anuncia.md)) |
| `rental_price` | decimal (10,2) | Não | Mensalidade do aluguel, maior que 0. Vazio = não oferece aluguel |
| `sale_price` | decimal (10,2) | Não | Valor da venda, maior que 0. Vazio = não oferece venda |
| `created_at` | data/hora | Sim | |
| `updated_at` | data/hora | Sim | |
| `deleted_at` | data/hora | Não | Retira o anúncio sem apagar o histórico |

Regras de preço, que viram `CHECK` no banco:

- Pelo menos um dos dois preços precisa estar preenchido.
- Com os dois preenchidos, `sale_price` precisa ser maior que `rental_price`.

### loans

Um registro por inscrição de aluguel. O aluguel é uma assinatura mensal: os meses pagos ficam em `loan_payments`.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `company_id` | inteiro | Sim | FK `company_id → companies.id` |
| `user_id` | inteiro | Sim | Quem alugou. FK (`company_id`, `user_id`) → `company_users` |
| `game_id` | inteiro | Sim | FK (`company_id`, `game_id`) → `games (company_id, id)`: o jogo é da mesma empresa |
| `loaned_at` | data/hora | Sim | Quando o usuário se inscreveu |
| `returned_at` | data/hora | Não | Vazio = em aberto. Preenchido na devolução, no cancelamento da inscrição ou quando o aluguel vira compra |
| `rental_price` | decimal (10,2) | Sim | Mensalidade do dia da inscrição |
| `created_at` | data/hora | Sim | |
| `updated_at` | data/hora | Sim | |

Um aluguel aberto por jogo por usuário: a coluna gerada `open_flag` (1 enquanto `returned_at` está vazio, NULL depois) entra em `UNIQUE (user_id, game_id, open_flag)`.

`loans` não tem `deleted_at`: aluguel é histórico e não se apaga. Um lançamento errado se corrige com outro registro ou com a devolução.

**Status calculado** (view `loans_status` no banco):

| Status | Quando |
|---|---|
| `pending_payment` | Inscrito, nenhum mês pago, não encerrado |
| `active` | Tem mês pago e ainda não chegou o prazo (vencimento do último mês − 3 dias) |
| `payment_overdue` | Chegou o prazo sem o mês seguinte pago e sem devolução. O usuário fica suspenso **naquela empresa** |
| `returned` | `returned_at` preenchido |

### loan_payments

Um registro por mês pago de um aluguel. Quem registra é o dono do jogo ou um admin da empresa.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `company_id` | inteiro | Sim | FK `company_id → companies.id` |
| `loan_id` | inteiro | Sim | FK (`company_id`, `loan_id`) → `loans (company_id, id)` |
| `period_number` | inteiro | Sim | 1º mês, 2º mês... Maior ou igual a 1. UQ junto com `loan_id` |
| `period_start` | data/hora | Sim | O 1º mês começa no pagamento; os seguintes, no vencimento do anterior |
| `period_end` | data/hora | Sim | Sempre 30 dias depois de `period_start`. Coluna gerada pelo banco, não se grava |
| `amount` | decimal (10,2) | Sim | Valor pago no mês, maior que 0 |
| `paid_at` | data/hora | Sim | Quando o pagamento foi registrado |
| `marked_by` | inteiro | Sim | Quem registrou (dono do jogo ou admin). FK (`company_id`, `marked_by`) → `company_users` |
| `created_at` | data/hora | Sim | |

UQ (`loan_id`, `period_number`): o mesmo mês não é pago duas vezes. `loan_payments` não tem `updated_at` nem `deleted_at`: pagamento é histórico.

### purchases

Um registro por compra. A compra é vitalícia: o jogo fica com o comprador para sempre.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `company_id` | inteiro | Sim | FK `company_id → companies.id` |
| `user_id` | inteiro | Sim | Quem comprou. FK (`company_id`, `user_id`) → `company_users` |
| `game_id` | inteiro | Sim | FK (`company_id`, `game_id`) → `games (company_id, id)` |
| `loan_id` | inteiro | Não | UQ. FK (`company_id`, `loan_id`) → `loans (company_id, id)`. Preenchido quando a compra encerrou um aluguel |
| `purchased_at` | data/hora | Sim | Quando foi comprado |
| `sale_price` | decimal (10,2) | Sim | Valor cobrado no dia da compra |
| `created_at` | data/hora | Sim | |

UQ (`user_id`, `game_id`): cada usuário compra um jogo uma única vez.

`purchases` não tem `updated_at` nem `deleted_at`: compra é histórico e não muda.

### genres

Catálogo de referência, igual para todas as empresas.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | inteiro | Sim | PK |
| `rawg_id` | inteiro | Sim | UQ |
| `name` | texto | Sim | |
| `created_at` | data/hora | Sim | |
| `updated_at` | data/hora | Sim | |

### game_genres

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `game_id` | inteiro | Sim | FK `game_id → games.id` |
| `genre_id` | inteiro | Sim | FK `genre_id → genres.id` |

PK composta (`game_id`, `genre_id`): o mesmo par não se repete. É a única tabela sem `id` próprio: é só uma ligação, sem dados. Apagar o jogo apaga as ligações; um gênero ligado a algum jogo não pode ser apagado (`RESTRICT`).

## Decisões de modelagem

- **Multi-tenant em banco único** ([ADR 0009](../adr/0009-multi-tenant-com-empresas.md)). Cada empresa tem os seus membros, anúncios, aluguéis e compras, separados pelo `company_id`. As FKs compostas garantem no banco que nada se mistura entre empresas, e a API filtra toda consulta pela empresa ativa da sessão.
- **Papel por empresa, em `company_users`.** A mesma pessoa pode ser `admin` numa empresa e `member` em outra. `users` guarda só a conta.
- **Chaves inteiras** ([ADR 0008](../adr/0008-chaves-inteiras-com-auto-increment.md)). `INT UNSIGNED AUTO_INCREMENT`, gerado pelo banco. A proteção contra ver dados alheios é a checagem de permissão e de empresa, não um id difícil de adivinhar.
- **Cada jogo tem um dono, numa empresa.** Como qualquer membro anuncia, o mesmo jogo do RAWG pode aparecer em anúncios de donos diferentes, e em empresas diferentes. Por isso `rawg_id` é único por empresa e dono (`company_id`, `owner_id`, `rawg_id`), e não na tabela toda. Os dados de catálogo (nome, data, capa) se repetem em cada anúncio, o que é aceitável no MVP. Se pesar, o catálogo pode ser separado dos anúncios depois.
- **Preço vazio = modalidade não oferecida.** Não existe coluna "tipo de anúncio": quem diz se o jogo pode ser alugado ou vendido são os próprios preços.
- **Sem controle de cópias.** Os jogos são digitais, então não há quantidade nem "esgotado". A única trava é uma cópia em aberto por jogo para cada usuário.
- **Status e suspensão são calculados, não gravados.** O status do aluguel sai de `returned_at` e do vencimento do último mês pago, e o usuário está suspenso numa empresa quando tem algum aluguel `payment_overdue` nela. A view `loans_status` faz essa conta no banco. Assim não existe coluna de status para atualizar todo dia.
- **Os preços são copiados para o aluguel e para a compra.** Se o dono mudar `games.rental_price` ou `games.sale_price`, os aluguéis em andamento continuam com a mensalidade da inscrição, e as compras com o valor pago.
- **Alugou e depois comprou:** o aluguel é encerrado (`returned_at` com a hora da compra) e a compra guarda o `loan_id` dele. O histórico mostra as duas coisas, e nenhum mês novo é cobrado.
- **As regras de aluguel e compra ficam nos services**, não em trigger do banco. No banco ficam só os `CHECK`, as chaves únicas, as colunas geradas (`loans.open_flag`, `loan_payments.period_end` e `sessions.expires_at`) e a view `loans_status`.
- **Nada se apaga de verdade, fora sessões e ligações de gênero.** Empresa, conta, vínculo e anúncio usam `deleted_at`, então as FKs de `company_users`, `games`, `loans`, `loan_payments` e `purchases` são `ON DELETE RESTRICT`.
- **`rawg_id` único em `genres`** garante que buscar o mesmo gênero duas vezes no RAWG não cria registros duplicados.
- **Gêneros em português.** O `name` guarda a tradução (Ação, Plataforma, Simulação...), e o `rawg_id` liga ao gênero do RAWG. Os 19 gêneros do RAWG entram no seed.

## Pendências

- Nenhuma pendência de modelagem aberta. Resolvidas em 04/12/2026, depois da avaliação de 03/12/2026: tabela de empresas, vínculo `company_users` com papel por empresa e chaves inteiras (ADR 0008 e 0009). Resolvidas em 02/12/2026: marketplace (ADR 0003), autenticação e sessão de 3h (ADR 0004), aluguel como assinatura mensal (ADR 0005) e capa enviada pelo dono.

## Diagrama para o dbdiagram.io

Cole o bloco abaixo em [dbdiagram.io](https://dbdiagram.io) para gerar o diagrama visual.

```dbml
Table companies {
  id integer [pk, increment]
  name varchar [not null]
  created_at timestamp [not null]
  updated_at timestamp [not null]
  deleted_at timestamp
}

Table users {
  id integer [pk, increment]
  name varchar [not null]
  email varchar [not null, unique]
  password_hash varchar [not null]
  created_at timestamp [not null]
  updated_at timestamp [not null]
  deleted_at timestamp
}

Table company_users {
  id integer [pk, increment]
  company_id integer [not null, ref: > companies.id]
  user_id integer [not null, ref: > users.id]
  role varchar [not null, default: 'member', note: 'member | admin, por empresa']
  created_at timestamp [not null]
  updated_at timestamp [not null]
  deleted_at timestamp [note: 'saiu ou foi removido da empresa']

  indexes {
    (company_id, user_id) [unique]
  }
}

Table sessions {
  id integer [pk, increment]
  user_id integer [not null, ref: > users.id]
  company_id integer [note: 'empresa ativa; vazio = sem empresa escolhida']
  token_hash varchar(64) [not null, unique, note: 'SHA-256 do token do cookie']
  created_at timestamp [not null]
  expires_at timestamp [not null, note: 'gerada: created_at + 3 horas']
}

Table games {
  id integer [pk, increment]
  company_id integer [not null, ref: > companies.id]
  owner_id integer [not null]
  rawg_id integer [not null]
  name varchar [not null]
  released_at date
  cover_url varchar [note: 'RAWG ou capa enviada pelo dono']
  description text [note: 'do admin, em português, ou do RAWG']
  rental_price decimal(10,2) [note: 'mensalidade; vazio = não aluga']
  sale_price decimal(10,2) [note: 'vazio = não vende; maior que rental_price']
  created_at timestamp [not null]
  updated_at timestamp [not null]
  deleted_at timestamp

  indexes {
    (company_id, owner_id, rawg_id) [unique]
    (company_id, id) [unique]
  }
}

Table loans {
  id integer [pk, increment]
  company_id integer [not null, ref: > companies.id]
  user_id integer [not null]
  game_id integer [not null]
  loaned_at timestamp [not null, note: 'inscrição']
  returned_at timestamp
  rental_price decimal(10,2) [not null, note: 'mensalidade da inscrição']
  created_at timestamp [not null]
  updated_at timestamp [not null]
  open_flag tinyint [note: 'gerada: 1 se aberto, NULL se devolvido']

  indexes {
    (user_id, game_id, open_flag) [unique]
    (company_id, id) [unique]
  }
}

Table loan_payments {
  id integer [pk, increment]
  company_id integer [not null, ref: > companies.id]
  loan_id integer [not null]
  period_number smallint [not null, note: '1º mês, 2º mês...']
  period_start timestamp [not null]
  period_end timestamp [not null, note: 'gerada: period_start + 30 dias']
  amount decimal(10,2) [not null]
  paid_at timestamp [not null]
  marked_by integer [not null, note: 'dono do jogo ou admin']
  created_at timestamp [not null]

  indexes {
    (loan_id, period_number) [unique]
  }
}

Table purchases {
  id integer [pk, increment]
  company_id integer [not null, ref: > companies.id]
  user_id integer [not null]
  game_id integer [not null]
  loan_id integer [unique]
  purchased_at timestamp [not null]
  sale_price decimal(10,2) [not null]
  created_at timestamp [not null]

  indexes {
    (user_id, game_id) [unique]
  }
}

Table genres {
  id integer [pk, increment]
  rawg_id integer [not null, unique]
  name varchar [not null]
  created_at timestamp [not null]
  updated_at timestamp [not null]
}

Table game_genres {
  game_id integer [not null, ref: > games.id]
  genre_id integer [not null, ref: > genres.id]

  indexes {
    (game_id, genre_id) [pk]
  }
}

// FKs compostas (multi-tenant): o company_id vai junto, e o banco recusa dados
// misturados entre empresas.
Ref: sessions.(company_id, user_id) > company_users.(company_id, user_id)
Ref: games.(company_id, owner_id) > company_users.(company_id, user_id)
Ref: loans.(company_id, user_id) > company_users.(company_id, user_id)
Ref: loans.(company_id, game_id) > games.(company_id, id)
Ref: loan_payments.(company_id, loan_id) > loans.(company_id, id)
Ref: loan_payments.(company_id, marked_by) > company_users.(company_id, user_id)
Ref: purchases.(company_id, user_id) > company_users.(company_id, user_id)
Ref: purchases.(company_id, game_id) > games.(company_id, id)
Ref: purchases.(company_id, loan_id) > loans.(company_id, id)
```
