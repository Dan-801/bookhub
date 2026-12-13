# STAYVILE

- **Trilha:** inicial (com itens da intermediária: login com token, filtro, erro 400 junto ao campo, carregamento na busca)
- **Acervo:** jogos

## Descrição

A STAYVILE é uma biblioteca digital de jogos para empresas (locadoras, clubes, lojas). É **multi-tenant**: cada empresa tem os seus membros, anúncios, aluguéis e compras.
O admin da empresa busca um jogo pelo nome no **RAWG** (API externa, chamada só pelo backend) e anuncia a ficha no banco, com descrição em português.
Cada anúncio pode ser alugado (mensalidade, 30 dias por mês pago), vendido (vitalício) ou os dois.
A página registra aluguel, pagamento de cada mês, devolução e compra, mostra os atrasados e o **Top 10 da semana**.

## MVP

Anunciar um jogo, alugar, devolver e comprar pela página, com o status do aluguel sempre visível e tudo gravado no MySQL.

## Estrutura

```
bookhub/
├── apps/
│   ├── api/   # backend: Node.js 24 + Express 5 + mysql2 (porta 3000)
│   │   ├── src/        routes/ middlewares/ controllers/ services/ repositories/ models/ clients/ config/
│   │   ├── db/         schema.sql, seed.sql, testes.sql, migrations/
│   │   └── tests/      testes automáticos (sem banco) e de integração (com MySQL)
│   └── web/   # frontend: Next.js 16 + React 19 + TypeScript (porta 3001)
│       └── src/        app/ (páginas e Server Actions), components/, lib/, proxy.ts
├── docs/      # rotas da API, modelagem do banco, ADRs, runbooks
└── .env.example   # modelo do .env da API
```

- [apps/api/README.md](apps/api/README.md): camadas, rotas implementadas e decisões do backend.
- [apps/web/README.md](apps/web/README.md): telas, estrutura e como o frontend fala com a API.
- [docs/api/rotas.md](docs/api/rotas.md): cada rota, com body, validações e status.
- [docs/architecture/modelagem-dados.md](docs/architecture/modelagem-dados.md): as 10 tabelas, as FKs (inclusive as compostas, que impedem misturar empresas) e as regras.
- [docs/adr/](docs/adr/): as decisões de arquitetura, uma por arquivo.

## Como rodar em localhost

Pré-requisitos: **Node.js 24 ou mais novo** (`node -v`) e um **MySQL 8.4** com o `schema.sql` e o `seed.sql` rodados (o banco `danidev` no EasyPanel, ou um local: veja [apps/api/db/README.md](apps/api/db/README.md)).

São **dois terminais**, um para cada lado.

### 1. Backend (API) — terminal 1

```bash
# na raiz do repositório: o .env da API fica aqui
cp .env.example .env          # Windows (PowerShell): Copy-Item .env.example .env
# preencha DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD e RAWG_API_KEY

cd apps/api
npm install
npm run dev                   # http://127.0.0.1:3000
```

Confira em `http://127.0.0.1:3000/health`: a resposta esperada é `{ "status": "ok", "db": "ok" }`.

### 2. Frontend — terminal 2

```bash
cd apps/web
npm install
cp .env.example .env.local    # Windows (PowerShell): Copy-Item .env.example .env.local
npm run dev                   # http://localhost:3001
```

Abra **http://localhost:3001**, crie uma conta (ou entre com uma conta de teste) e escolha a empresa.

### Variáveis

| Onde | Variável | Para que serve |
|---|---|---|
| `.env` (raiz) | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Banco MySQL. Para o `danidev` do EasyPanel a partir do computador: host externo e porta externa do serviço |
| `.env` (raiz) | `RAWG_API_KEY` | Chave do RAWG, só no servidor. Sem ela a API sobe, mas buscar e anunciar respondem `502` |
| `.env` (raiz) | `CORS_ORIGINS` | Origens liberadas no CORS (padrão `http://localhost:3001`) |
| `.env` (raiz) | `HOST`, `PORT` | Onde a API escuta (padrão `127.0.0.1:3000`) |
| `apps/web/.env.local` | `API_URL` | Endereço da API para o servidor do Next (padrão `http://localhost:3000`) |
| `apps/web/.env.local` | `NEXT_PUBLIC_API_URL` | Endereço da API para o navegador (exige CORS) |

### Testes

```bash
cd apps/api && npm test             # 223 testes, sem banco
cd apps/api && npm run test:mysql   # 34 testes de integração com o MySQL do .env
cd apps/web && npm test             # regras de tela
cd apps/web && npm run lint && npm run build
```

## Integração frontend ↔ backend

| Ação na tela | Rota da API |
|---|---|
| Abrir a vitrine | `GET /games` (+ `GET /games/ranking` para o Top 10) |
| Buscar jogo para anunciar | `GET /rawg/games?search=` (o backend chama o RAWG e normaliza) |
| Anunciar | `POST /games` com `rawg_id`, preços e descrição |
| Alugar / comprar | `POST /loans` / `POST /purchases` com `game_id` |
| Registrar mês pago | `POST /loans/:id/payments` |
| Devolver | `POST /loans/:id/return` |

O servidor do Next chama a API com `Authorization: Bearer <token>`; o token fica num cookie `HttpOnly` e o navegador não o lê. A API tem CORS liberado só para `http://localhost:3001`. Detalhes no [ADR 0010](docs/adr/0010-frontend-nextjs-e-token-bearer.md).
