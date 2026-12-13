# ADR 0003 - Marketplace: cada jogo tem um dono

## Status
Aceito. O `admin` passou a ser por empresa no [ADR 0009](0009-multi-tenant-com-empresas.md), e só o admin anuncia desde o [ADR 0011](0011-so-admin-anuncia.md)

## Contexto
O tema do curso é o BookHub, uma biblioteca em que a própria plataforma tem o acervo e empresta as obras. Na primeira modelagem da STAYVILE era assim também: um acervo de jogos e os empréstimos.

Em 17/11/2026 a ideia mudou. A STAYVILE passou a ser um **marketplace**: qualquer usuário anuncia os próprios jogos e escolhe se oferece cada um para alugar, para vender ou as duas coisas. A mudança mexe em tabelas, permissões e regras de aluguel e compra, então precisa ficar registrada.

Restrições:

- Os jogos são digitais, então não existe "cópia física" nem estoque.
- A ficha do jogo (nome, data, capa, gêneros) vem do RAWG.
- O pagamento de verdade fica fora do MVP.

## Decisão
**Cada jogo anunciado tem um dono** (`games.owner_id → users.id`).

- Qualquer membro anuncia jogos. Só o dono ou um admin altera preços, gêneros e capa, ou retira o anúncio.
- O dono define as modalidades pelos preços: `rental_price` (mensalidade do aluguel) e `sale_price` (venda vitalícia). Preço vazio = modalidade não oferecida. Pelo menos um precisa estar preenchido e, com os dois, a venda precisa ser maior que o aluguel.
- O mesmo jogo do RAWG pode ter anúncios de donos diferentes. Por isso o `rawg_id` é único por dono (`UNIQUE (owner_id, rawg_id)`), e não na tabela toda.
- O dono não aluga nem compra o próprio jogo.
- Sem controle de cópias. A única trava é **um aluguel em aberto por jogo para cada usuário**.

## Alternativas consideradas
- **Acervo da plataforma (biblioteca, como o BookHub)**
  - Prós: mais simples. Não há dono, só admin cadastra jogos e as permissões são poucas.
  - Contras: não é a ideia da STAYVILE. Ninguém além do admin poderia oferecer jogos.
- **Catálogo separado dos anúncios** (`catalog_games` com a ficha do RAWG + `listings` com dono e preços)
  - Prós: a ficha do RAWG não se repete em cada anúncio do mesmo jogo.
  - Contras: mais uma tabela e mais um JOIN em quase toda consulta. No volume do MVP a repetição não pesa.

## Consequências
- As rotas de jogos passam a checar "dono ou admin", e as de aluguel e compra checam "não é o dono".
- Os dados de catálogo (nome, data, capa) se repetem em cada anúncio do mesmo jogo. Se pesar, dá para separar catálogo e anúncio depois, como na segunda alternativa.
- Um usuário que retirou um anúncio não pode anunciar o mesmo jogo de novo, por causa do `UNIQUE (owner_id, rawg_id)`. A reativação de anúncio está nas pendências das rotas.
- Pagamento, repasse ao dono e comissão da plataforma continuam fora do MVP. O pagamento do aluguel é só registrado (ver ADR 0005).
