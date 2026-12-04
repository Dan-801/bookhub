# ADR 0004 - Autenticação com sessão guardada no banco

## Status
Aceito. A sessão passou a guardar a empresa ativa no [ADR 0009](0009-multi-tenant-com-empresas.md)

## Contexto
Para anunciar, alugar ou comprar é preciso estar logado. As rotas (`docs/api/rotas.md`) já previam login por sessão guardada no banco, e a duração da sessão estava em aberto.

Restrições:

- A página é HTML/CSS/JS puro, servida junto com a API.
- O banco é MySQL (ADR 0002).
- É preciso conseguir encerrar uma sessão na hora: no logout, na troca de senha e na desativação da conta.

## Decisão
**Sessão guardada no banco, identificada por um cookie, valendo 3 horas fixas a partir do login.**

- No login, a API gera um token aleatório (32 bytes de `crypto.randomBytes`) e o envia num cookie `HttpOnly`, `Secure` e `SameSite=Lax`.
- No banco (`sessions`) fica só o **hash SHA-256 do token** (`token_hash`), nunca o token.
- **Duração: 3h a partir do login**, sem renovar com o uso. O banco calcula `expires_at = created_at + 3 horas` numa coluna gerada, então ninguém grava outro prazo.
- A cada requisição, a API procura a sessão pelo hash do cookie. Sessão inexistente ou com `expires_at` vencido conta como sem login (`401`).
- O logout apaga a linha da sessão. A troca de senha apaga as outras sessões do usuário, e a desativação da conta apaga todas.

## Alternativas consideradas
- **JWT no cookie, sem guardar nada no banco**
  - Prós: a API não consulta o banco a cada requisição.
  - Contras: não dá para encerrar um token antes de ele vencer sem montar uma lista de bloqueio, o que acaba guardando estado no banco do mesmo jeito. O logout e a troca de senha ficam fracos.
- **Sessão que renova a cada uso** (expira depois de X tempo parado)
  - Prós: quem está usando não cai no meio da tarefa.
  - Contras: uma sessão roubada pode durar para sempre se for usada sempre. A decisão foi pelo prazo fixo de 3h, mais simples de explicar e de testar.

## Consequências
- Depois de 3h o usuário precisa entrar de novo, mesmo no meio do uso. A página deve tratar o `401` levando para o login.
- Sessões vencidas continuam na tabela até serem apagadas. Uma limpeza periódica (`DELETE FROM sessions WHERE expires_at < NOW()`) pode entrar depois.
- O token nunca aparece no banco. Quem lê a tabela não consegue usar as sessões.
- Mudar a duração exige alterar a coluna gerada (`ALTER TABLE`), o que é proposital: é uma regra de segurança.
