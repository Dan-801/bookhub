# apps/web/

Frontend da STAYVILE em **Next.js 16** (App Router, React 19, TypeScript), na porta **3001**. Conversa com a API (`apps/api`, porta 3000) **pelo servidor do Next**: o navegador recebe a página pronta e nunca vê o token ([ADR 0010](../../docs/adr/0010-frontend-nextjs-e-token-bearer.md)).

## Como rodar

Pré-requisitos: **Node.js 24** e a **API no ar** (`npm run dev` na pasta `apps/api`, veja o [README da API](../api/README.md#como-rodar)).

```bash
cd apps/web
npm install
cp .env.example .env.local   # no Windows (PowerShell): Copy-Item .env.example .env.local
npm run dev                  # http://localhost:3001
```

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento na porta 3001 |
| `npm run build` | Build de produção (confere os tipos) |
| `npm start` | Roda o build na porta 3001 |
| `npm run lint` | ESLint |
| `npm test` | Testes das regras de tela (`tests/`), no Node, sem navegador |

### Variáveis (`.env.local`)

| Variável | Para que serve |
|---|---|
| `API_URL` | Endereço da API usado pelo **servidor** do Next (Server Components e Server Actions). Servidor → API não passa por CORS |
| `NEXT_PUBLIC_API_URL` | Endereço da API para o **navegador**. Vai no JavaScript da página (nunca ponha segredo com esse prefixo) e exige a origem `http://localhost:3001` no `CORS_ORIGINS` da API. Hoje nenhuma tela usa |

Mudou o `.env.local`? Reinicie o `npm run dev`.

### Contas para testar

Com o seed carregado no banco **local**, `npm run senha-dev` (na pasta `apps/api`) dá uma senha a cada conta e mostra no terminal. Ou crie uma conta na tela de entrada.

| Conta | Papel | Para ver |
|---|---|---|
| `dani@example.com` | admin nas duas empresas | Anunciar, editar anúncio, registrar pagamento, membros, escolher a empresa no login |
| `eva@example.com` | membro só da Locadora Pixel | Entra direto na empresa; alugar, comprar, devolver |
| `bruno@example.com` | membro das duas, **suspenso** na Pixel | Faixa de suspensão e botões bloqueados |

## Telas

| Endereço | Tela | API |
|---|---|---|
| `/login` | Entrar ou criar conta | `POST /auth/login`, `POST /users` |
| `/empresa` | Escolher a empresa (quem participa de várias) ou criar uma | `GET /companies`, `PUT /auth/company`, `POST /companies` |
| `/vitrine` | **Top 10 da semana**, filtros (nome, gênero, oferta) e os jogos com descrição, preços e situação | `GET /games/ranking`, `GET /games`, `GET /loans`, `GET /purchases`, `POST /loans`, `POST /purchases` |
| `/vitrine/[id]` | Ficha do jogo: capa, descrição inteira, gêneros. Dono ou admin edita preços e descrição, ou retira | `GET /games/:id`, `PATCH /games/:id`, `DELETE /games/:id` |
| `/anunciar` | **Só admin.** Busca no RAWG ("Buscando no RAWG…"), escolha do jogo, preços e descrição em português | `GET /rawg/games`, `POST /games` |
| `/alugueis` | Aluguéis com filtro de status; pagar o mês (dono ou admin), devolver, ver meses pagos | `GET /loans`, `POST /loans/:id/payments`, `POST /loans/:id/return` |
| `/compras` | Compras feitas e vendas | `GET /purchases` |
| `/membros` | **Só admin.** Membros, papel, remover, adicionar pelo e-mail | `GET/POST /members`, `PATCH/DELETE /members/:user_id` |

O layout da loja tem a **barra de cima** (marca, busca na vitrine, "Anunciar jogo" para admin, empresa ativa, quem está logado e Sair) e o **menu lateral retrátil** (seções, gêneros, "para alugar / para comprar" e trocar de empresa). Recolhido, o menu mostra só os ícones, e a escolha fica salva no navegador. No celular, ele abre por cima da página. O fundo é um céu azul com estrelas pequenas e um brilho de glitter, que para de piscar para quem pede menos movimento no sistema.

## Estrutura

```
src/
├── proxy.ts              # sem o cookie do token, qualquer página leva para /login
├── app/
│   ├── layout.tsx        # <html>, fonte e o céu estrelado (globals.css)
│   ├── login/            # entrar / criar conta (Server Actions em actions.ts)
│   ├── empresa/          # escolher ou criar a empresa ativa
│   ├── actions/sessao.ts # sair, trocar e criar empresa
│   └── (loja)/           # grupo de rotas com o layout da loja (barra + menu)
│       ├── layout.tsx    # confere o login na API (GET /users/me) e a empresa ativa
│       ├── actions.ts    # Server Actions de escrita: alugar, comprar, pagar, anunciar...
│       ├── loading.tsx   # "Carregando…" enquanto a página busca os dados
│       ├── error.tsx     # último recurso para erro inesperado
│       ├── vitrine/ anunciar/ alugueis/ compras/ membros/
├── components/
│   ├── ui/               # Botao, BotaoConfirmar, Campo, Etiqueta, Aviso, Paginacao, Toast, Capa
│   ├── shell/            # AppShell, BarraTopo, MenuLateral, SeletorEmpresa, Logo
│   ├── jogos/            # CartaoJogo, AcoesJogo, FeedTop10, FiltrosVitrine, PainelAnunciar, EditarAnuncio
│   ├── alugueis/         # AcoesAluguel
│   └── membros/          # LinhaMembro, NovoMembro
└── lib/
    ├── api.ts            # apiFetch + ApiError. Só no servidor ("server-only")
    ├── session.ts        # cookie HttpOnly com o token (3 horas, como a sessão da API)
    ├── auth.ts           # getConta(): quem está logado, com cache() por requisição
    ├── data.ts           # leituras para as páginas + carregar(): erro vira texto na tela
    ├── acoes.ts          # executar(): base das Server Actions (token, revalidatePath, erros)
    ├── erros.ts          # mensagem e campos a partir de um ApiError
    ├── regras.ts         # regras de tela, sem React (testadas em tests/regras.test.ts)
    ├── format.ts         # reais, datas, plural
    └── types.ts          # formatos das respostas da API
```

## Como a integração funciona

```
Navegador ── pede a página ──▶ Servidor do Next (3001) ── Authorization: Bearer ──▶ API Express (3000) ── SQL ──▶ MySQL
   ▲  cookie stayvile_token (HttpOnly)       lib/api.ts (server-only)                  valida a sessão no banco
   └──────────── página pronta (HTML) ◀────────────┘
```

- **Login** (`login/actions.ts`): `POST /auth/login` devolve a conta e o `token`. O Next guarda o token num cookie `HttpOnly`, que o JavaScript do navegador não lê (protege contra XSS).
- **Leitura**: as páginas são Server Components e chamam `lib/data.ts`. Cada resposta tem quatro estados na tela: carregando (`loading.tsx`), erro da API (caixa vermelha com a mensagem), lista vazia (texto explicando) e sucesso.
- **Escrita**: botões e formulários chamam Server Actions. Depois de gravar, `revalidatePath` recarrega as páginas, então a lista e o Top 10 se atualizam sozinhos.
- **Erros**: `fetch` não falha em 400 ou 500, por isso o `apiFetch` confere `res.ok` e transforma a resposta `{ error: { code, message, details } }` num `ApiError`. Os erros de validação (400) aparecem **junto do campo**. Sessão vencida (401) volta para o login; sem empresa ativa, para `/empresa`. **Backend desligado** mostra "Não consegui falar com a API. O backend está rodando na porta 3000?".
- **Regras de tela** (`lib/regras.ts`): quais botões cada pessoa vê (alugar, comprar, devolver, cancelar, pagar) e por que um botão vem bloqueado. A API confere tudo de novo.
- **Ações sem volta** (comprar, devolver, pagar, retirar, remover) pedem confirmação: o primeiro clique troca o texto do botão, e só o segundo, em até 5 segundos, executa.

## Testes

```bash
npm test   # tests/regras.test.ts: o Node 24 roda o TypeScript direto, sem instalar nada a mais
```

O CI ([.github/workflows/web.yml](../../.github/workflows/web.yml)) roda `npm ci`, lint, testes e build.
