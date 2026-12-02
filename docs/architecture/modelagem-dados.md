# Modelagem de dados

Pseudo-modelagem inicial do banco da STAYVILE, a biblioteca digital de jogos do projeto BookHub.

O objetivo é ter o core do banco desenhado antes da primeira migration: quais entidades existem, como se relacionam e quais campos são obrigatórios.

O banco é **MySQL 8.4** ([ADR 0002](../adr/0002-mysql-como-banco.md)). O SQL que cria as tabelas está em [`apps/api/db/schema.sql`](../../apps/api/db/schema.sql). Nas tabelas abaixo, `uuid` vira `CHAR(36)` e `texto` vira `VARCHAR` com tamanho definido no schema.

A STAYVILE funciona como um marketplace: qualquer usuário pode anunciar os próprios jogos e escolher se oferece cada um para **alugar** (assinatura mensal, ver [ADR 0005](../adr/0005-aluguel-como-assinatura-mensal.md)), para **vender** (valor maior, o jogo fica com o comprador para sempre) ou as duas coisas. Os jogos são digitais, então não há controle de cópias.

No texto, aluguel e empréstimo são a mesma coisa. A tabela continua se chamando `loans`.

## Visão geral

| Tabela | O que guarda | No MVP? |
|---|---|---|
| `users` | Conta de quem usa a plataforma: anuncia, aluga e compra jogos | Sim |
| `sessions` | Sessões de login abertas, uma por aparelho/navegador | Sim |
| `games` | Jogo anunciado por um usuário: ficha do RAWG e preços de aluguel e venda | Sim |
| `loans` | Cada inscrição de aluguel: quem alugou, qual jogo, mensalidade e devolução | Sim |
| `loan_payments` | Cada mês pago de um aluguel: período, valor e quem marcou o pagamento | Sim |
| `purchases` | Cada compra: quem comprou, qual jogo e por quanto | Sim |
| `genres` | Gêneros de jogo vindos do RAWG (os 19, com nome em português) | Sim |
| `game_genres` | Liga jogos e gêneros (tabela de junção) | Sim |

## Relacionamentos

| Relação | Tipo | Como funciona |
|---|---|---|
| `users` → `sessions` | 1:N | Um usuário pode estar logado em vários aparelhos; cada sessão é de um único usuário |
| `users` → `games` | 1:N | Um usuário pode anunciar vários jogos; cada jogo tem um único dono (`owner_id`) |
| `users` → `loans` | 1:N | Um usuário pode ter vários aluguéis; cada aluguel é de um único usuário |
| `games` → `loans` | 1:N | Um jogo pode ser alugado várias vezes; cada aluguel é de um único jogo |
| `users` → `purchases` | 1:N | Um usuário pode comprar vários jogos; cada compra é de um único usuário |
| `games` → `purchases` | 1:N | Um jogo pode ser vendido para várias pessoas; cada compra é de um único jogo |
| `loans` → `loan_payments` | 1:N | Um aluguel tem um registro por mês pago; cada mês é de um único aluguel |
| `users` → `loan_payments` | 1:N | Quem marcou o pagamento (`marked_by`): o dono do jogo ou um admin |
| `loans` → `purchases` | 1:0..1 | Quando quem está alugando compra o jogo, a compra aponta para o aluguel que ela encerrou |
| `games` ↔ `genres` | N:N | Um jogo tem vários gêneros e um gênero tem vários jogos, ligados pela `game_genres` |

```
users 1 ──── N sessions                   (login guardado no banco)
users 1 ──── N games                      (dono do anúncio: owner_id)
users 1 ──── N loans      N ──── 1 games
users 1 ──── N purchases  N ──── 1 games
loans 1 ──── N loan_payments              (um por mês pago)
loans 1 ──── 0..1 purchases               (loan_id, quando o aluguel vira compra)
games N ──── N genres                     (via game_genres)
```

## Tabelas

Legenda: **PK** chave primária · **FK** chave estrangeira · **UQ** valor único · **Obrig.** campo obrigatório (NOT NULL).

### users

Conta do usuário. Precisa de login para anunciar, alugar ou comprar um jogo.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | uuid | Sim | PK (ver ADR 0001) |
| `name` | texto | Sim | |
| `email` | texto | Sim | UQ, usado no login |
| `password_hash` | texto | Sim | Guarda só o hash, nunca a senha |
| `role` | texto | Sim | `member` ou `admin`, padrão `member` |
| `created_at` | data/hora | Sim | |
| `updated_at` | data/hora | Sim | |
| `deleted_at` | data/hora | Não | Preenchido quando a conta é desativada |

### sessions

Sessão de login guardada no banco ([ADR 0004](../adr/0004-autenticacao-sessao-no-banco.md)). O cookie leva um token aleatório gerado pela API; o banco guarda só o hash dele.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | uuid | Sim | PK |
| `user_id` | uuid | Sim | FK `user_id → users.id`. Apagar o usuário apaga as sessões (`ON DELETE CASCADE`) |
| `token_hash` | texto (64) | Sim | UQ. SHA-256 do token do cookie |
| `created_at` | data/hora | Sim | |
| `expires_at` | data/hora | Sim | Sempre 3 horas depois de `created_at`. Coluna gerada pelo banco, não se grava |

Logout e troca de senha apagam as linhas da sessão. Não há `deleted_at`.

### games

Jogo anunciado por um usuário. Os dados de catálogo vêm do RAWG; o dono define os preços.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | uuid | Sim | PK |
| `owner_id` | uuid | Sim | FK `owner_id → users.id`, quem anunciou o jogo |
| `rawg_id` | inteiro | Sim | UQ junto com `owner_id`: o mesmo dono não anuncia o mesmo jogo duas vezes |
| `name` | texto | Sim | |
| `released_at` | data | Não | Nem todo jogo do RAWG tem data |
| `cover_url` | texto | Não | Capa do RAWG, ou a enviada pelo dono, que substitui a do RAWG (arquivo em `uploads/covers/` no servidor) |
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
| `id` | uuid | Sim | PK |
| `user_id` | uuid | Sim | FK `user_id → users.id` |
| `game_id` | uuid | Sim | FK `game_id → games.id` |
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
| `payment_overdue` | Chegou o prazo sem o mês seguinte pago e sem devolução. O usuário fica suspenso |
| `returned` | `returned_at` preenchido |

### loan_payments

Um registro por mês pago de um aluguel. Quem registra é o dono do jogo ou um admin.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | uuid | Sim | PK |
| `loan_id` | uuid | Sim | FK `loan_id → loans.id` |
| `period_number` | inteiro | Sim | 1º mês, 2º mês... Maior ou igual a 1. UQ junto com `loan_id` |
| `period_start` | data/hora | Sim | O 1º mês começa no pagamento; os seguintes, no vencimento do anterior |
| `period_end` | data/hora | Sim | Sempre 30 dias depois de `period_start`. Coluna gerada pelo banco, não se grava |
| `amount` | decimal (10,2) | Sim | Valor pago no mês, maior que 0 |
| `paid_at` | data/hora | Sim | Quando o pagamento foi registrado |
| `marked_by` | uuid | Sim | FK `marked_by → users.id`, quem registrou (dono do jogo ou admin) |
| `created_at` | data/hora | Sim | |

UQ (`loan_id`, `period_number`): o mesmo mês não é pago duas vezes. `loan_payments` não tem `updated_at` nem `deleted_at`: pagamento é histórico.

### purchases

Um registro por compra. A compra é vitalícia: o jogo fica com o comprador para sempre.

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | uuid | Sim | PK |
| `user_id` | uuid | Sim | FK `user_id → users.id`, quem comprou |
| `game_id` | uuid | Sim | FK `game_id → games.id` |
| `loan_id` | uuid | Não | FK `loan_id → loans.id`, UQ. Preenchido quando a compra encerrou um aluguel |
| `purchased_at` | data/hora | Sim | Quando foi comprado |
| `sale_price` | decimal (10,2) | Sim | Valor cobrado no dia da compra |
| `created_at` | data/hora | Sim | |

UQ (`user_id`, `game_id`): cada usuário compra um jogo uma única vez.

`purchases` não tem `updated_at` nem `deleted_at`: compra é histórico e não muda.

### genres

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `id` | uuid | Sim | PK |
| `rawg_id` | inteiro | Sim | UQ |
| `name` | texto | Sim | |
| `created_at` | data/hora | Sim | |
| `updated_at` | data/hora | Sim | |

### game_genres

| Coluna | Tipo | Obrig. | Regra |
|---|---|---|---|
| `game_id` | uuid | Sim | FK `game_id → games.id` |
| `genre_id` | uuid | Sim | FK `genre_id → genres.id` |

PK composta (`game_id`, `genre_id`): o mesmo par não se repete. Apagar o jogo apaga as ligações; um gênero ligado a algum jogo não pode ser apagado (`RESTRICT`).

## Decisões de modelagem

- **Cada jogo tem um dono.** Como qualquer usuário anuncia, o mesmo jogo do RAWG pode aparecer em anúncios de donos diferentes. Por isso `rawg_id` é único por dono (`owner_id`, `rawg_id`), e não na tabela toda. Os dados de catálogo (nome, data, capa) se repetem em cada anúncio, o que é aceitável no MVP. Se pesar, o catálogo pode ser separado dos anúncios depois.
- **Preço vazio = modalidade não oferecida.** Não existe coluna "tipo de anúncio": quem diz se o jogo pode ser alugado ou vendido são os próprios preços.
- **Sem controle de cópias.** Os jogos são digitais, então não há quantidade nem "esgotado". A única trava é uma cópia em aberto por jogo para cada usuário.
- **Status e suspensão são calculados, não gravados.** O status do aluguel sai de `returned_at` e do vencimento do último mês pago, e o usuário está suspenso quando tem algum aluguel `payment_overdue`. A view `loans_status` faz essa conta no banco. Assim não existe coluna de status para atualizar todo dia.
- **Os preços são copiados para o aluguel e para a compra.** Se o dono mudar `games.rental_price` ou `games.sale_price`, os aluguéis em andamento continuam com a mensalidade da inscrição, e as compras com o valor pago.
- **Alugou e depois comprou:** o aluguel é encerrado (`returned_at` com a hora da compra) e a compra guarda o `loan_id` dele. O histórico mostra as duas coisas, e nenhum mês novo é cobrado.
- **As regras de aluguel e compra ficam nos services**, não em trigger do banco. No banco ficam só os `CHECK`, as chaves únicas, as colunas geradas (`loans.open_flag`, `loan_payments.period_end` e `sessions.expires_at`) e a view `loans_status`.
- **Nada se apaga de verdade, fora sessões e ligações de gênero.** Conta e anúncio usam `deleted_at`, então as FKs de `games`, `loans`, `loan_payments` e `purchases` são `ON DELETE RESTRICT`.
- **`rawg_id` único em `genres`** garante que buscar o mesmo gênero duas vezes no RAWG não cria registros duplicados.
- **Gêneros em português.** O `name` guarda a tradução (Ação, Plataforma, Simulação...), e o `rawg_id` liga ao gênero do RAWG. Os 19 gêneros do RAWG entram no seed.

## Pendências

- Nenhuma pendência de modelagem aberta. Resolvidas em 02/12/2026: marketplace (ADR 0003), autenticação e sessão de 3h (ADR 0004), aluguel como assinatura mensal (ADR 0005) e capa enviada pelo dono.

## Diagrama para o dbdiagram.io

Cole o bloco abaixo em [dbdiagram.io](https://dbdiagram.io) para gerar o diagrama visual.

```dbml
Table users {
  id uuid [pk]
  name varchar [not null]
  email varchar [not null, unique]
  password_hash varchar [not null]
  role varchar [not null, default: 'member', note: 'member | admin']
  created_at timestamp [not null]
  updated_at timestamp [not null]
  deleted_at timestamp
}

Table sessions {
  id uuid [pk]
  user_id uuid [not null, ref: > users.id]
  token_hash varchar(64) [not null, unique, note: 'SHA-256 do token do cookie']
  created_at timestamp [not null]
  expires_at timestamp [not null, note: 'gerada: created_at + 3 horas']
}

Table games {
  id uuid [pk]
  owner_id uuid [not null, ref: > users.id]
  rawg_id integer [not null]
  name varchar [not null]
  released_at date
  cover_url varchar [note: 'RAWG ou capa enviada pelo dono']
  rental_price decimal(10,2) [note: 'mensalidade; vazio = não aluga']
  sale_price decimal(10,2) [note: 'vazio = não vende; maior que rental_price']
  created_at timestamp [not null]
  updated_at timestamp [not null]
  deleted_at timestamp

  indexes {
    (owner_id, rawg_id) [unique]
  }
}

Table loans {
  id uuid [pk]
  user_id uuid [not null, ref: > users.id]
  game_id uuid [not null, ref: > games.id]
  loaned_at timestamp [not null, note: 'inscrição']
  returned_at timestamp
  rental_price decimal(10,2) [not null, note: 'mensalidade da inscrição']
  created_at timestamp [not null]
  updated_at timestamp [not null]
  open_flag tinyint [note: 'gerada: 1 se aberto, NULL se devolvido']

  indexes {
    (user_id, game_id, open_flag) [unique]
  }
}

Table loan_payments {
  id uuid [pk]
  loan_id uuid [not null, ref: > loans.id]
  period_number smallint [not null, note: '1º mês, 2º mês...']
  period_start timestamp [not null]
  period_end timestamp [not null, note: 'gerada: period_start + 30 dias']
  amount decimal(10,2) [not null]
  paid_at timestamp [not null]
  marked_by uuid [not null, ref: > users.id, note: 'dono do jogo ou admin']
  created_at timestamp [not null]

  indexes {
    (loan_id, period_number) [unique]
  }
}

Table purchases {
  id uuid [pk]
  user_id uuid [not null, ref: > users.id]
  game_id uuid [not null, ref: > games.id]
  loan_id uuid [unique, ref: - loans.id]
  purchased_at timestamp [not null]
  sale_price decimal(10,2) [not null]
  created_at timestamp [not null]

  indexes {
    (user_id, game_id) [unique]
  }
}

Table genres {
  id uuid [pk]
  rawg_id integer [not null, unique]
  name varchar [not null]
  created_at timestamp [not null]
  updated_at timestamp [not null]
}

Table game_genres {
  game_id uuid [not null, ref: > games.id]
  genre_id uuid [not null, ref: > genres.id]

  indexes {
    (game_id, genre_id) [pk]
  }
}
```
