# ADR 0007 - Hash de senha com scrypt, do próprio Node

## Status
Aceito

## Contexto
O cadastro e o login (`POST /users` e `POST /auth/login`) precisam guardar a senha de um jeito que, se a tabela `users` vazar, ninguém consiga descobrir as senhas com facilidade. As rotas e a modelagem já diziam que só o hash vai para `users.password_hash` (`VARCHAR(255)`), mas não diziam qual algoritmo.

Restrições:

- A API é Node 24 + Express 5, com o mínimo de dependências (ADR 0006).
- O hash precisa ser lento e caro de propósito. Um hash rápido (SHA-256, MD5) permite testar bilhões de senhas por segundo.
- O CI roda os testes sem banco. Cada hash a mais nos testes pesa no tempo da suíte.

## Decisão
**scrypt, do módulo `node:crypto`, com N = 2^15, r = 8 e p = 3** (32 MiB de memória e cerca de 200 ms por hash). É uma das combinações mínimas que a OWASP recomenda para o scrypt.

- Cada senha ganha um **sal aleatório** de 16 bytes, então duas senhas iguais viram hashes diferentes.
- O valor gravado leva os parâmetros junto: `scrypt$N$r$p$<sal base64>$<hash base64>`, com cerca de 130 caracteres. Dá para aumentar o custo no futuro: as senhas novas usam o custo novo, e as antigas continuam conferindo com os parâmetros gravados nelas.
- A comparação é feita em **tempo constante** (`timingSafeEqual`).
- **E-mail inexistente gasta o mesmo tempo** de uma conferência de verdade. Sem isso, a demora da resposta revelaria quais e-mails têm conta, o que a rota de login já proíbe na mensagem de erro.
- O serviço de senha é **injetado** na aplicação (`criarApp({ senha })`). Os testes das rotas usam um custo baixo para rodar rápido. Um teste separado confere o custo de produção.

## Alternativas consideradas
- **bcrypt** (pacote `bcrypt` ou `bcryptjs`)
  - Prós: o mais conhecido, com muito material de curso.
  - Contras: é uma dependência a mais. O `bcrypt` nativo precisa compilar no `npm install`, o que costuma falhar no Windows e em containers enxutos. O `bcryptjs` é lento demais em JavaScript puro. O bcrypt também ignora o que passa de 72 bytes da senha.
- **Argon2id** (pacote `argon2`)
  - Prós: é a primeira recomendação da OWASP hoje.
  - Contras: também é dependência nativa, com o mesmo problema de compilação. O ganho de segurança em relação ao scrypt bem configurado não compensa no MVP.
- **PBKDF2** (também no `node:crypto`)
  - Prós: nativo e simples.
  - Contras: só gasta CPU, não memória. Isso facilita o ataque com placa de vídeo, e a OWASP pede 600 mil iterações para compensar.

## Consequências
- Nenhuma dependência nova: o `npm install` continua só com Express e mysql2.
- O login leva cerca de 200 ms de propósito. Com 32 MiB por hash, dez logins ao mesmo tempo usam cerca de 320 MiB, e isso precisa caber no container do EasyPanel.
- Os marcadores `seed-sem-login` do `seed.sql` não são um hash válido, então as contas do seed continuam sem conseguir entrar. Para testar com um admin, crie a conta pela rota e promova pelo banco (`UPDATE users SET role = 'admin' ...`).
- Ainda não há limite de tentativas de login. O custo do scrypt deixa o ataque mais lento, mas não substitui um limite por IP ou por conta, que fica para depois do MVP.
