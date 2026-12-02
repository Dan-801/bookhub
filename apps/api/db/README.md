# db/

Scripts do banco da STAYVILE em **MySQL 8.4**, rodando como serviço no EasyPanel do grupo DevHub.

| Arquivo | O que faz | Quando rodar |
|---|---|---|
| `schema.sql` | Cria as 7 tabelas, na ordem pai → filho | Uma vez, com o banco vazio |
| `seed.sql` | Dados de exemplo: 4 usuários, os 3 jogos da página, aluguéis e compras | Depois do schema, só em desenvolvimento |
| `testes.sql` | Consultas com JOIN, erros de propósito (FK, CHECK, UNIQUE) e UPDATE seguro | Depois do seed, um bloco por vez |

A modelagem completa e as regras estão em [modelagem-dados.md](../../../docs/architecture/modelagem-dados.md). A escolha do MySQL está no [ADR 0002](../../../docs/adr/0002-mysql-como-banco.md).

## Serviço no EasyPanel

| Campo | Valor |
|---|---|
| Serviço | `danidev` (tipo MySQL) |
| Imagem | `mysql:8.4` |
| Banco | `danidev` |
| Usuário | o do serviço (não usar o root no dia a dia) |
| Senhas | **só no EasyPanel e no `.env` local, nunca no repositório** |

### Criar o serviço

Criado em 02/12/2026 no projeto `devhub` (EasyPanel v2.38), assim:

1. No EasyPanel, abra o projeto `devhub`.
2. **+ Serviço → MySQL**.
3. Preencha **Nome do Serviço**, **Nome do Banco de Dados** e **Usuário** com `danidev`.
4. Deixe **Senha** e **Senha Root** vazias: o EasyPanel gera senhas aleatórias. Para ver, use a aba **Credenciais** do serviço.
5. Em **Imagem Docker**, escreva `mysql:8.4`. Vazio, ele usaria a versão mais recente (`mysql:9`). Os `CHECK` do schema só funcionam a partir da 8.0.16.
6. **Criar** e espere a bolinha do serviço ficar verde.

### Conectar

- **De dentro do EasyPanel** (a API, quando estiver lá): use o host interno que aparece em *Credentials*, na porta `3306`.
- **Do seu computador** (DBeaver ou MySQL Workbench): exponha uma porta externa no serviço e use o IP do servidor + essa porta. Exponha só enquanto for usar: porta aberta é porta que qualquer um pode tentar.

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

### Variáveis de ambiente da API

Quando a API for conectar, ela vai ler do `.env` (que o git ignora):

```
DB_HOST=
DB_PORT=3306
DB_NAME=danidev
DB_USER=
DB_PASSWORD=
```

## Decisões que vivem no banco

- **UUID em `CHAR(36)`**, com `DEFAULT (UUID())` como reserva. A API deve gerar o id (UUID v4) antes do insert: o `UUID()` do MySQL é a versão 1, baseada em hora e máquina, e é mais previsível (ver ADR 0002).
- **`loans.due_at` é coluna gerada**: sempre `loaned_at + 30 dias`. Não dá para gravar outro prazo.
- **Um aluguel aberto por jogo por usuário**: a coluna gerada `open_flag` vale 1 enquanto o aluguel está aberto e NULL depois. O `UNIQUE (user_id, game_id, open_flag)` barra o segundo aluguel aberto.
- **Sessão guarda só o hash do token** (`token_hash`, SHA-256). O token em si fica só no cookie.
- **ON DELETE**: `sessions` e `game_genres` (lado do jogo) apagam junto. Todo o resto é `RESTRICT`, porque conta e anúncio são desativados com `deleted_at`, nunca apagados, e o histórico de aluguel e compra não pode sumir.
- As demais regras (dono não aluga o próprio jogo, suspenso não aluga nem compra, quem comprou não aluga) ficam nos services da API.
