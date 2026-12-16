# db/

Scripts do banco da STAYVILE em **MySQL 8.4**. O banco roda em dois lugares, com os mesmos scripts:

- **No EasyPanel do grupo DevHub** (serviço `danidev`): é o banco que a API vai usar quando for publicada.
- **No computador, só para desenvolver** ([Banco local](#banco-local-desenvolvimento)): a API em desenvolvimento usa este, sem tocar no servidor.

| Arquivo | O que faz | Quando rodar |
|---|---|---|
| `schema.sql` | Cria as 10 tabelas (multi-tenant, com `companies` e `company_users`), na ordem pai → filho, e a view `loans_status` (status calculado dos aluguéis) | Uma vez, com o banco vazio |
| `seed.sql` | Dados de exemplo: 2 empresas, 5 usuários com papéis diferentes em cada empresa, os 19 gêneros do RAWG, os jogos da página com os gêneros, um aluguel de cada status, mensalidades e compras | Depois do schema, só em desenvolvimento |
| `migrations/` | Mudanças para bancos que já existem: `001-descricao-dos-jogos.sql` (coluna `games.description`) e `002-dani-admin-no-seed.sql` (Dani admin onde anuncia). Ver [Migrações](#migrações) | Uma vez cada, em ordem, num banco criado antes de 13/12/2026 |
| `testes.sql` | Consultas com JOIN (inclusive as N:N de usuários × empresas e de jogos × gêneros), 17 erros de propósito (FK, FK composta entre empresas, CHECK, UNIQUE, ENUM, colunas geradas) e UPDATE seguro | Depois do seed, um bloco por vez |

A modelagem completa e as regras estão em [modelagem-dados.md](../../../docs/architecture/modelagem-dados.md). A escolha do MySQL está no [ADR 0002](../../../docs/adr/0002-mysql-como-banco.md), o aluguel como assinatura mensal no [ADR 0005](../../../docs/adr/0005-aluguel-como-assinatura-mensal.md), as chaves inteiras no [ADR 0008](../../../docs/adr/0008-chaves-inteiras-com-auto-increment.md) e o multi-tenant no [ADR 0009](../../../docs/adr/0009-multi-tenant-com-empresas.md).

## Migrações

Um banco criado com o `schema.sql` e o `seed.sql` **antes de 13/12/2026** (o MySQL local e o `danidev`) precisa destas duas, em ordem, uma vez cada. Um banco novo, criado com os scripts atuais, já nasce assim.

| Arquivo | O que muda | Rodar de novo |
|---|---|---|
| `001-descricao-dos-jogos.sql` | `ALTER TABLE games ADD COLUMN description TEXT NULL` ([ADR 0011](../../../docs/adr/0011-so-admin-anuncia.md)) | Dá erro `Duplicate column name`, sem estragar nada |
| `002-dani-admin-no-seed.sql` | A Dani, dona dos anúncios do seed, vira admin nas duas empresas (só admin anuncia) | Não muda nada |

Depois da 001, `npm run descricoes` (na pasta `apps/api`, com o `.env` apontando para o banco certo) busca no RAWG a descrição dos jogos que estão sem. Rodar de novo não muda o que já tem.

No banco local foram aplicadas em 13/12/2026, com `mysql -u root -h 127.0.0.1 danidev < migrations/001-descricao-dos-jogos.sql` (e o mesmo para a 002). No EasyPanel, pelo phpMyAdmin (aba SQL) ou pelo console do serviço, como em [Rodar os scripts](#rodar-os-scripts).

## Atualizar um banco com o schema antigo

O schema de 04/12/2026 (empresas, `company_users` e chaves inteiras) não é compatível com o anterior (UUID e `users.role`): não dá para migrar coluna por coluna. Num banco **só de desenvolvimento ou de teste**, apague tudo e rode de novo:

```sql
DROP VIEW IF EXISTS loans_status;
DROP TABLE IF EXISTS purchases, loan_payments, loans, game_genres, games, sessions,
  company_users, genres, users, companies;
```

Depois rode `schema.sql` e `seed.sql`. O `DROP` apaga também as contas criadas pela API.

## Serviço no EasyPanel

| Campo | Valor |
|---|---|
| Serviço | `danidev` (tipo MySQL) |
| Imagem | `mysql:8.4` |
| Banco | `danidev` |
| Usuário | o do serviço (não usar o root no dia a dia) |
| Senhas | **só no EasyPanel e no `.env` local, nunca no repositório** |

### Criar o serviço

Criado em 02/12/2026 (e recriado no mesmo dia com o schema da assinatura mensal) no projeto `devhub` (EasyPanel v2.38), assim:

1. No EasyPanel, abra o projeto `devhub`.
2. **+ Serviço → MySQL**.
3. Preencha **Nome do Serviço**, **Nome do Banco de Dados** e **Usuário** com `danidev`.
4. Deixe **Senha** e **Senha Root** vazias: o EasyPanel gera senhas aleatórias. Para ver, use a aba **Credenciais** do serviço.
5. Em **Imagem Docker**, escreva `mysql:8.4`. Vazio, ele usaria a versão mais recente (`mysql:9`). Os `CHECK` do schema só funcionam a partir da 8.0.16.
6. **Criar** e espere a bolinha do serviço ficar verde.

**Em 13/12/2026 o serviço não existia mais no EasyPanel** (o projeto `devhub` foi reorganizado, e os serviços de vários alunos sumiram). Ele foi criado de novo com os mesmos passos acima (`mysql:8.4`, banco e usuário `danidev`, senhas geradas), com a **porta externa 5590** (aba **Expor**), e recebeu uma cópia do banco local: `mysqldump` do local sem os dados de `sessions`, com o `DEFINER` da view `loans_status` retirado (o usuário `danidev` não pode criar view em nome do `root`). Depois da importação, as contagens das 9 tabelas de dados e das constraints (12 CHECK, 18 FK, 10 PK, 11 UNIQUE) saíram iguais às do local. Como a cópia já tinha as migrações 001 e 002 e as descrições, não foi preciso rodá-las.

Em 04/12/2026 as tabelas foram recriadas com o schema multi-tenant, pelo console, seguindo [Atualizar um banco com o schema antigo](#atualizar-um-banco-com-o-schema-antigo). Antes havia só os dados do seed. Depois, a estrutura foi conferida contra o banco local: o MD5 das colunas, constraints, chaves e regras das FKs saiu igual nos dois (51 constraints). Uma inserção misturando empresas foi recusada com `ERROR 1452 (fk_loans_game)`.

### Conectar

- **De dentro do EasyPanel** (a API, quando estiver lá): use o host interno que aparece em *Credentials*, na porta `3306`.
- **Do seu computador** (a API rodando em localhost, DBeaver, MySQL Workbench): exponha uma porta externa no serviço (aba **Expor**) e use o host externo `easypanel.cffranquias.com.br` + essa porta, como no guia do backend do curso. Porta aberta é porta que qualquer um pode tentar: senha forte e, de preferência, `DB_SSL_CA`.

### Rodar os scripts

**Pelo console do EasyPanel (sem expor porta).** Foi assim que o banco foi criado. Abra o serviço, clique no botão `>_` e escolha **Bash**. O container já tem as variáveis `MYSQL_USER`, `MYSQL_PASSWORD` e `MYSQL_DATABASE`, então dá para entrar sem digitar senha:

```bash
export MYSQL_PWD="$MYSQL_PASSWORD"
mysql -u "$MYSQL_USER" "$MYSQL_DATABASE"
```

Cole o conteúdo do script no prompt `mysql>`, ou grave em `/tmp` e rode com `< /tmp/schema.sql`. Ao terminar, apague os arquivos de `/tmp` e clique em **Desconectar**.

**Pelo DBeaver ou pelo Workbench**, conectado ao banco `danidev`:

1. Abra e execute `schema.sql` inteiro.
2. Abra e execute `seed.sql` inteiro, na mesma conexão (ele usa variáveis `@...`).
3. Rode `testes.sql` bloco por bloco. Os blocos da parte B precisam falhar.

## Banco local (desenvolvimento)

Montado em 02/12/2026 para desenvolver a API sem mexer no servidor da empresa. É o MySQL 8.4.9 em ZIP (sem instalador): não vira serviço do Windows, não pede administrador e só fica ligado enquanto alguém liga. Para remover, basta apagar a pasta.

| Item | Valor |
|---|---|
| Pasta | `C:\Users\Usuario\DEVHUB\mysql-local` (fora do repositório) |
| Arquivo baixado | `mysql-8.4.9-winx64.zip`, de `cdn.mysql.com`, com a assinatura GPG da MySQL Release Engineering conferida |
| Configuração | `mysql-local/my.ini`: escuta **só em 127.0.0.1:3306**, `utf8mb4` e **fuso UTC** (igual ao EasyPanel) |
| Dados | `mysql-local/data` |
| Banco e usuário | `danidev` e `danidev`, com acesso só ao banco `danidev`. A senha foi gerada por script e está só no `.env` da raiz |
| Root | sem senha, mas só aceita conexão do próprio computador. Use só para administrar |

Como foi montado (para refazer em outro computador):

1. Extrair o ZIP em `mysql-local/` e criar o `my.ini` com `basedir`, `datadir`, `bind-address=127.0.0.1`, `port=3306`, `character-set-server=utf8mb4` e `default-time-zone=+00:00`.
2. Inicializar os dados: `mysqld --defaults-file=.../my.ini --initialize-insecure`.
3. Ligar: `mysqld --defaults-file=.../my.ini`.
4. Como root, criar o banco `danidev` (`utf8mb4`) e o usuário `danidev` com `GRANT ALL ON danidev.*`.
5. Rodar `schema.sql` e depois `seed.sql` com `mysql --default-character-set=utf8mb4 ... < arquivo.sql`. Sem essa opção, o cliente do Windows lê o arquivo em outra codificação e os acentos dos gêneros entram errados ("Ação" vira "A├º├úo"). Em 02/12/2026 eles rodaram do zero sem erro, e o `testes.sql` deu os mesmos resultados do EasyPanel. Em 04/12/2026 o banco local foi recriado com o schema multi-tenant: as consultas da parte A deram o esperado, e os 17 blocos da parte B falharam com o erro anotado em cada um.

Ligar, desligar e resolver problemas: [runbook banco-local-nao-conecta](../../../docs/runbooks/banco-local-nao-conecta.md).

## Variáveis de ambiente da API

A API lê do `.env` da raiz do repositório (que o git ignora). O modelo está no [.env.example](../../../.env.example):

```
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=danidev
DB_USER=
DB_PASSWORD=
DB_SSL_CA=
```

- `DB_HOST`: `127.0.0.1` com o MySQL local; `easypanel.cffranquias.com.br` (com a porta externa em `DB_PORT`) para usar o `danidev` do computador; o host interno do serviço só para uma API rodando dentro do EasyPanel.
- `DB_SSL_CA` é opcional: o caminho do `ca.pem` do MySQL, para a API conferir o certificado do banco ([ADR 0006](../../../docs/adr/0006-node-express-mysql2-na-api.md)).

## Gêneros

Os 19 gêneros do RAWG (`GET /api/genres`, conferidos pelo Postman em 02/12/2026), com o nome traduzido para português. O `rawg_id` é o id do RAWG.

| rawg_id | RAWG | Na STAYVILE |
|---|---|---|
| 4 | Action | Ação |
| 51 | Indie | Indie |
| 3 | Adventure | Aventura |
| 5 | RPG | RPG |
| 10 | Strategy | Estratégia |
| 2 | Shooter | Tiro |
| 40 | Casual | Casual |
| 14 | Simulation | Simulação |
| 7 | Puzzle | Quebra-cabeça |
| 11 | Arcade | Arcade |
| 83 | Platformer | Plataforma |
| 59 | Massively Multiplayer | MMO |
| 1 | Racing | Corrida |
| 15 | Sports | Esportes |
| 6 | Fighting | Luta |
| 19 | Family | Família |
| 28 | Board Games | Tabuleiro |
| 17 | Card | Cartas |
| 34 | Educational | Educativo |

Os gêneros são um catálogo único, igual para todas as empresas (não têm `company_id`).

Gêneros dos jogos de exemplo, como vêm do RAWG:

| Jogo | Gêneros |
|---|---|
| Hollow Knight | Ação, Indie, Plataforma |
| Stardew Valley | RPG, Simulação, Indie |
| Celeste | Indie, Plataforma |

Ao rodar os scripts pelo console, use `mysql --default-character-set=utf8mb4` para os acentos irem certos.

## Decisões que vivem no banco

- **Chaves `INT UNSIGNED AUTO_INCREMENT`** (ADR 0008). O banco gera o id, e a API lê o `insertId`. O seed usa ids fixos (1, 2, 3...) para as consultas ficarem legíveis.
- **Multi-tenant em banco único** (ADR 0009). `games`, `loans`, `loan_payments`, `purchases` e `sessions` têm `company_id`. As FKs entre elas são compostas, com o `company_id` junto (`(company_id, game_id)` → `games (company_id, id)`, `(company_id, user_id)` → `company_users`). Por isso o banco recusa um aluguel numa empresa de um jogo de outra, ou um anúncio de quem não é membro (`testes.sql`, B4 a B7).
- **Papel por empresa em `company_users`**, com `UNIQUE (company_id, user_id)`. Sair da empresa preenche `deleted_at`; voltar reaproveita a linha.
- **Sessão com empresa ativa** (`sessions.company_id`, pode ser vazio). A FK `(company_id, user_id)` → `company_users` garante que é uma empresa da pessoa.
- **Colunas geradas** (o banco calcula, ninguém grava): `loan_payments.period_end` = início do mês + 30 dias, e `sessions.expires_at` = login + 3 horas.
- **Status do aluguel calculado na view `loans_status`**: `pending_payment`, `active`, `payment_overdue` ou `returned`, com o vencimento (`paid_until`) e o prazo para pagar ou devolver (`renewal_deadline` = vencimento − 3 dias). A API lê dessa view em vez de repetir a regra.
- **Um aluguel aberto por jogo por usuário**: a coluna gerada `open_flag` vale 1 enquanto o aluguel está aberto e NULL depois. O `UNIQUE (user_id, game_id, open_flag)` barra o segundo aluguel aberto.
- **Suspensão por empresa**: a view `loans_status` tem `company_id`, e a API calcula `is_suspended` só com os aluguéis da empresa ativa.
- **Sessão guarda só o hash do token** (`token_hash`, SHA-256). O token em si fica só no cookie.
- **ON DELETE**: `sessions` e `game_genres` (lado do jogo) apagam junto. Todo o resto é `RESTRICT`, porque empresa, conta, vínculo e anúncio são desativados com `deleted_at`, nunca apagados, e o histórico de aluguel, mensalidade e compra não pode sumir.
- As demais regras (dono não aluga o próprio jogo, suspenso não aluga nem compra, quem comprou não aluga, só o dono ou admin da empresa marca pagamento, no máximo um mês adiantado, a empresa nunca fica sem admin) ficam nos services da API.
