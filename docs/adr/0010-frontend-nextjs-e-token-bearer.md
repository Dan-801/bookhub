# ADR 0010 - Frontend em Next.js, chamando a API pelo servidor com token Bearer

## Status
Aceito em 13/12/2026. Complementa o [ADR 0004](0004-autenticacao-sessao-no-banco.md): a sessão continua no banco, e o token passa a poder ir também no cabeçalho `Authorization`. Substitui a decisão do site em HTML/JS puro servido pela própria API (PR #16).

## Contexto
Até o PR #16, o site (`apps/web`) era HTML, CSS e JavaScript puros, sem framework, servido pela própria API no mesmo endereço (`http://127.0.0.1:3000`). O cookie de sessão ia junto em cada chamada e não havia CORS para configurar.

A entrega final do curso (16/12/2026) avalia a "estrutura das aulas" no backend **e no frontend** (pastas, rotas, services, middlewares, componentes) e a integração entre os dois. A aula de integração e o repositório de referência (`frontend-bookhub`) usam:

- Next.js numa porta própria (3001), separado da API (3000);
- `lib/api.ts` só no servidor, chamando a API com `Authorization: Bearer`;
- o token num cookie `HttpOnly` do Next, Server Actions para escrever e `proxy.ts` para proteger as páginas;
- CORS ligado na API, com a origem do frontend.

A nota anterior de estrutura foi 3/5, por não seguir a estrutura das aulas.

## Decisão

### 1. `apps/web` passa a ser um app Next.js na porta 3001
Mesmas telas do site anterior (entrar, escolher empresa, vitrine, anunciar, aluguéis, compras, membros), organizadas como na aula:

- `src/app/`: as páginas (Server Components), as Server Actions de escrita e os estados de carregamento e erro.
- `src/components/`: `ui/` (botão, campo, aviso...), `shell/` (barra de cima, menu lateral), e um grupo por assunto (`jogos/`, `alugueis/`, `membros/`).
- `src/lib/`: `api.ts` (cliente HTTP, só no servidor), `session.ts` (cookie do token), `auth.ts` (quem está logado), `data.ts` (leituras), `acoes.ts` (base das escritas), `regras.ts` (regras de tela, testadas com `node --test`).
- `src/proxy.ts`: sem cookie, qualquer página leva para `/login`. Quem valida de verdade é a API.

### 2. Quem chama a API é o servidor do Next
O navegador só recebe a página pronta. Servidor chamando servidor não passa por CORS, e o token nunca chega ao JavaScript do navegador.

### 3. A API aceita o token em `Authorization: Bearer`
- `POST /auth/login` devolve o token também no corpo (campo `token`), além do cookie `stayvile_sessao`.
- O servidor do Next guarda esse token num cookie `HttpOnly` dele (`stayvile_token`, 3 horas, igual à sessão) e o envia em `Authorization: Bearer <token>`.
- O `exigirLogin` lê primeiro o `Authorization` e, sem ele, o cookie. O token é o mesmo nos dois casos: continua valendo só o hash no banco, o logout apaga a sessão e a troca de empresa vale na hora.

### 4. CORS com origens do `.env`
`cors({ origin: CORS_ORIGINS })` antes das rotas (padrão `http://localhost:3001`), sem liberar todas as origens. Hoje nenhuma tela chama a API pelo navegador; o CORS já fica certo para quando alguma chamar.

### 5. A API deixa de servir o site
A rota que entregava `index.html`, `css/` e `js/` sai. A `Content-Security-Policy` passa a ser a de uma API que só devolve JSON (`default-src 'none'`).

## Alternativas consideradas
- **Manter o site em JS puro e só reorganizar as pastas**
  - Prós: menos trabalho e menos risco perto da entrega; o site já funcionava e tinha testes.
  - Contras: não segue a estrutura da aula (Next.js, componentes, Server Actions), que é critério da nota.
- **Next.js chamando a API pelo navegador (Client Components com `fetch`)**
  - Prós: é a trilha inicial da aula; mostra o CORS na prática.
  - Contras: o token precisaria ficar acessível ao JavaScript (ou o cookie da API precisaria de `SameSite=None` entre portas). Pelo servidor, o token fica protegido e os erros são tratados num lugar só.
- **Trocar a sessão no banco por JWT, como o backend de referência**
  - Prós: igual ao exemplo da aula.
  - Contras: perde o logout de verdade e a troca de empresa na hora (ADR 0004 e 0009), e mexe em todas as rotas. O token Bearer opaco dá o mesmo uso no frontend sem perder isso.

## Consequências
- Para rodar o projeto são dois processos: API na 3000 (`apps/api`) e frontend na 3001 (`apps/web`).
- O `.env` da API ganha `CORS_ORIGINS`; o frontend tem o próprio `.env.local` com `API_URL` (servidor) e `NEXT_PUBLIC_API_URL` (navegador).
- O `Dockerfile` da branch `feature/deploy`, que empacotava a API com o site, deixa de servir e precisa ser refeito se o deploy voltar.
- O cookie `stayvile_sessao` continua sendo enviado no login, para o Postman e para quem já usava.
