# ADR 0002 - MySQL como banco de dados

## Status
Aceito. A parte do UUID foi substituída pelo [ADR 0008](0008-chaves-inteiras-com-auto-increment.md)

## Contexto
A modelagem (`docs/architecture/modelagem-dados.md`) e as rotas (`docs/api/rotas.md`) já estão definidas, e a próxima entrega do curso é criar o banco de verdade como serviço no EasyPanel do grupo DevHub. A aula de Banco de Dados Intermediário usa MySQL, e o serviço do grupo será MySQL.

O ADR 0001 decidiu usar UUID em todas as chaves e deixou para este ADR confirmar como gerar UUID no banco escolhido. Ele citava o `gen_random_uuid()` do PostgreSQL, que não existe no MySQL.

O modelo depende de três recursos do banco:

- `CHECK` para as regras de preço de `games`.
- Chaves estrangeiras com `ON DELETE` para proteger o histórico.
- Um jeito de garantir "um aluguel aberto por jogo por usuário", que no PostgreSQL seria um índice parcial.

## Decisão
Usar **MySQL 8.4 (LTS)**, imagem `mysql:8.4`, com tabelas InnoDB em `utf8mb4`.

Sobre o UUID do ADR 0001:

- As chaves são `CHAR(36)` com `DEFAULT (UUID())`.
- A API gera o id (UUID v4, por exemplo `crypto.randomUUID()` no Node) antes do insert. O `DEFAULT` fica só como reserva.

Sobre o índice parcial:

- `loans` tem uma coluna gerada `open_flag` (1 enquanto o aluguel está aberto, NULL depois) e `UNIQUE (user_id, game_id, open_flag)`. O MySQL aceita vários NULL em um UNIQUE, então só o aluguel aberto conta.

## Alternativas consideradas
- **PostgreSQL**
  - Prós: tem `gen_random_uuid()` (v4), tipo `uuid` nativo e índice parcial.
  - Contras: não é o banco da aula nem o do serviço do grupo, então ficaríamos sem o apoio da turma e do material.
- **UUID em `BINARY(16)`** (com `UUID_TO_BIN`)
  - Prós: ocupa 16 bytes em vez de 36 e indexa melhor.
  - Contras: aparece ilegível no DBeaver e no Workbench, e toda consulta à mão precisa de `BIN_TO_UUID`. O ganho de espaço não pesa no volume do projeto.

## Consequências
- **O `UUID()` do MySQL é versão 1**: é montado com a hora e um identificador da máquina, então é mais previsível que o v4. Por isso a API gera o id. Se o `DEFAULT` for usado, o argumento do ADR 0001 de "não dá para adivinhar o próximo id" fica mais fraco. A checagem de permissão na API continua obrigatória de qualquer jeito.
- O token de sessão não usa UUID: é um valor aleatório gerado pela API, e no banco fica só o hash dele (`sessions.token_hash`).
- `CHECK` exige MySQL 8.0.16 ou mais novo. Em versões anteriores, o MySQL aceita o `CHECK` e o ignora sem avisar.
- O prazo do aluguel (`loans.due_at`) virou coluna gerada (`loaned_at + 30 dias`), então o banco garante a regra dos 30 dias fixos.
- Os scripts ficam em `apps/api/db/`: `schema.sql`, `seed.sql` e `testes.sql`.
