# STAYVILE

- **Trilha:** inicial
- **Acervo:** jogos

## Descrição

A STAYVILE é uma biblioteca digital de jogos em formato de marketplace.
Qualquer usuário busca um jogo pelo nome no RAWG e anuncia a ficha no banco local.
O dono escolhe se oferece o jogo para alugar (valor mensal, por 30 dias), para vender (valor maior, vitalício) ou as duas coisas.
A página registra aluguel, devolução e compra, e mostra os atrasados.

## MVP

Anunciar um jogo, alugar, devolver e comprar pela página, com o status do aluguel sempre visível.

## Frontend

O site (HTML, CSS e JavaScript, sem framework) está em [apps/web/](apps/web/) e é servido pela própria API: com a API no ar, abra `http://127.0.0.1:3000`. Login, escolha da empresa, vitrine, anúncio pelo RAWG, aluguel, pagamentos, compras e membros já usam o banco. O README da pasta explica cada tela e como testar com as contas do seed.