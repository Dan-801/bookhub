# ADR 0006 - API em Node.js com Express e mysql2

## Status
Aceito

## Contexto
As rotas estão planejadas (`docs/api/rotas.md`), o banco existe (MySQL 8.4, ADR 0002) e o login foi decidido (sessão no banco, ADR 0004). Faltava escolher a stack da API, que o `apps/api/README.md` deixava "a definir".

Restrições:

- A página é HTML, CSS e JavaScript puros. Com a API em JavaScript, o grupo trabalha numa linguagem só.
- O ADR 0002 já prevê a API gerando UUID v4 com `crypto.randomUUID()` do Node.
- As pastas da API já seguem camadas: `routes → middlewares → controllers → services → repositories → models`.
- O curso trabalha SQL de verdade (JOIN, CHECK, transação). As consultas precisam ficar visíveis, não escondidas atrás de uma biblioteca.
- A publicação será no EasyPanel, num container ao lado do serviço `danidev`.

## Decisão
**Node.js 24 (LTS) + Express 5 + mysql2, com o SQL escrito à mão nos repositories.**

- **Express 5**: um router e middlewares, encaixa direto nas camadas existentes. A versão 5 encaminha sozinha os erros de funções `async` para o middleware de erro central.
- **mysql2/promise** com um pool de conexões. Toda consulta usa placeholders (`?`), nunca texto concatenado, o que impede SQL injection.
- **Sem ORM**: o SQL fica nos repositories, igual ao que é testado no `testes.sql`. As travas continuam no banco (FK, CHECK, UNIQUE, colunas geradas), e a API traduz os erros do banco em respostas HTTP.
- **Módulos ES** (`import`/`export`) e configuração só por variáveis de ambiente. Em desenvolvimento, o `.env` da raiz é lido com `node --env-file-if-exists`, sem pacote extra. No EasyPanel, os valores vêm das variáveis do serviço.
- **Testes com `node:test`**, que já vem no Node. As rotas são testadas com requisições de verdade numa porta livre, e o banco pode ser trocado por um de mentira, porque o `criarApp({ db })` recebe o banco por parâmetro.
- **Conexão com o banco sempre por TLS e em UTC** (detalhes nas consequências).

## Alternativas consideradas
- **Fastify**
  - Prós: mais rápido e com validação por schema embutida.
  - Contras: menos material de curso e de exemplo. O ganho de desempenho não aparece no volume do MVP.
- **NestJS**
  - Prós: estrutura pronta, injeção de dependência, TypeScript.
  - Contras: muita estrutura e conceitos novos de uma vez (decorators, módulos, providers) para uma API de cerca de 26 rotas.
- **ORM (Prisma ou Sequelize)**
  - Prós: menos SQL repetitivo e migrações automáticas.
  - Contras: esconde justamente o SQL que o curso trabalha, duplica as regras que já estão no `schema.sql` e cria um segundo lugar para manter o modelo.

## Consequências
- O SQL de cada rota fica explícito nos repositories e pode ser conferido no banco do mesmo jeito que o `testes.sql`.
- Sem ORM, mudanças no banco continuam sendo feitas em scripts SQL versionados em `apps/api/db/`.
- **TLS obrigatório na conexão.** O login padrão do MySQL 8.4 (`caching_sha2_password`) exige conexão criptografada no primeiro acesso de cada usuário depois que o servidor reinicia. Sem TLS, a API ficaria sem banco até alguém entrar por outro cliente (isso aconteceu no teste do esqueleto). O MySQL gera o próprio certificado. Com `DB_SSL_CA` (caminho do `ca.pem` do servidor), a API confere o certificado. Sem ela, a conexão é criptografada mas o certificado não é conferido, o que é aceitável só enquanto o banco estiver na mesma máquina ou na rede interna do EasyPanel, sem porta exposta.
- **Datas em UTC.** O pool lê e grava `DATETIME` como UTC e cada conexão usa `time_zone = '+00:00'`, como pedem as rotas. O MySQL local de desenvolvimento também roda em UTC, igual ao do EasyPanel.
- Para publicar, será preciso um serviço de app no EasyPanel com Node 24, as variáveis `DB_*`, `HOST=0.0.0.0` e um volume para `uploads/` (capas).
