# ADR 0011 - Só o admin da empresa anuncia jogos, com descrição e Top 10 da semana

## Status
Aceito em 13/12/2026. Muda quem anuncia no [ADR 0003](0003-marketplace-jogos-com-dono.md): antes, qualquer membro anunciava.

## Contexto
No ADR 0003, todo membro podia anunciar os próprios jogos. Com as empresas ([ADR 0009](0009-multi-tenant-com-empresas.md)), cada empresa é uma locadora ou loja, e a vitrine é dela. A usuária decidiu, ao revisar o frontend novo, que a vitrine é montada pela empresa: os membros alugam e compram, e quem anuncia é o admin.

Na mesma revisão, pediu duas coisas para a vitrine: a descrição de cada jogo e um destaque com os jogos mais vendidos e alugados da semana.

## Decisão
- **`POST /games` e `GET /rawg/games` exigem admin da empresa ativa** (`exigirAdmin` na rota). Membro recebe `403`, e o RAWG nem é chamado.
- **Quem já é dono continua dono.** Alterar e retirar seguem "dono do anúncio ou admin": quem anunciou como admin e depois virou membro ainda cuida dos anúncios que fez. No seed, a Dani, dona dos anúncios, passa a ser admin nas duas empresas (migração 002).
- **Descrição:** coluna `games.description` (`TEXT`, até 5.000 caracteres). Ao anunciar, vem o texto que o admin escreveu em português ou, sem ele, o `description_raw` do RAWG (que só existe em inglês). O dono ou um admin troca a descrição no `PATCH /games/:id`; `null` deixa sem. Migração 001 e `npm run descricoes` para os anúncios que já existiam.
- **Top 10 da semana** (`GET /games/ranking`): últimos 7 dias pelo relógio do banco, **por anúncio**, duas listas: mais comprados (`purchases`) e mais alugados (inscrições em `loans`). Anúncio retirado não entra.

## Alternativas consideradas
- **Manter todo membro anunciando**
  - Prós: nada muda na API nem no seed.
  - Contras: não é o que a usuária quer para a vitrine da empresa.
- **Transferir para um admin os anúncios feitos por membros**
  - Prós: todo anúncio teria um admin como dono.
  - Contras: muda o dono dos aluguéis do seed (quem registra o pagamento) e apaga a história de quem anunciou.
- **Top 10 somando o mesmo jogo do RAWG de donos diferentes**
  - Prós: mostra o jogo mais procurado, não o anúncio.
  - Contras: o clique leva a qual anúncio? Por anúncio, cada linha abre uma ficha só.
- **Traduzir a descrição do RAWG automaticamente**
  - Prós: tudo em português sem esforço.
  - Contras: exige outro serviço externo (e chave). O admin escrever o texto é mais simples e fica do jeito da empresa.

## Consequências
- A tela mostra "Anunciar jogo" só para admin, na barra de cima.
- Os testes que tinham um membro anunciando passaram a promover a pessoa, anunciar e rebaixar (`comoAdminTemporario`).
- Bancos que já existiam (o local e o `danidev`) precisam das migrações 001 e 002, em `apps/api/db/migrations/`.
