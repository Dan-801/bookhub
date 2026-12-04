# apps/web/

Site da STAYVILE: a página onde a pessoa entra, escolhe a empresa, anuncia jogos do RAWG, aluga, compra, devolve e acompanha os pagamentos.

HTML, CSS e JavaScript puros, sem framework e sem etapa de build. O JavaScript usa módulos do próprio navegador (`<script type="module">`).

## Como rodar

O site fala com a API, então não abre mais com dois cliques no `index.html`: **a própria API serve o site**, no mesmo endereço. Assim o cookie de sessão vai junto em cada chamada, sem configurar CORS.

1. Suba a API (veja [apps/api/README.md](../api/README.md#como-rodar)): `npm run dev` na pasta `apps/api`.
2. Abra `http://127.0.0.1:3000`.
3. Crie uma conta na página, ou entre com uma conta do seed depois de rodar `npm run senha-dev` na pasta `apps/api` (o script mostra a senha de cada conta no terminal).

Com o seed, dá para ver as duas empresas (Locadora Pixel e Clube do Cartucho), um aluguel de cada status e a suspensão por atraso.

## Telas

| Tela | O que tem |
|---|---|
| **Entrar / Criar conta** | Login por e-mail e senha. Criar conta já entra em seguida |
| **Escolha a empresa** | Aparece quando a pessoa participa de várias empresas (ou de nenhuma). Dá para escolher uma ou criar outra (quem cria vira admin) |
| **Vitrine** | Os jogos da empresa ativa, com busca por nome, filtro de gênero e de modalidade, e paginação. Na coluna ao lado, **Anunciar jogo**: busca no RAWG, escolha do jogo e preços |
| **Aluguéis** | Os aluguéis que a pessoa fez e os dos jogos que ela anuncia (o admin vê todos), com filtro por status, meses pagos e prazos |
| **Compras** | As compras que a pessoa fez e as dos jogos que ela anuncia (o admin vê todas) |
| **Membros** | Só para admin: adicionar uma conta pelo e-mail, mudar o papel, remover. O próprio admin pode sair da empresa |

No topo ficam as seções, o seletor da empresa ativa, o nome com o papel e o botão **Sair**. Quando a pessoa está suspensa na empresa ativa, uma faixa vermelha avisa o motivo.

## Regras que a página mostra

A API confere tudo de novo. A página só evita mostrar botões que dariam erro, e explica o motivo quando um botão vem desativado.

| Situação no cartão do jogo | Botões |
|---|---|
| **Disponível** | Alugar e/ou Comprar, conforme o que o dono oferece |
| **Inscrito, aguardando o 1º pagamento** | Cancelar inscrição, Comprar |
| **Alugado por você até dd/mm/aaaa** | Devolver, Comprar (a compra encerra o aluguel) |
| **Pagamento em atraso** | Devolver. Comprar fica bloqueado pela suspensão |
| **Seu (vitalício)** | Nenhum |
| **Seu anúncio** | Preços e Retirar. O dono não aluga nem compra o próprio jogo |

- O **admin** também vê Preços e Retirar nos anúncios dos outros.
- **Suspenso** na empresa (aluguel em atraso): Alugar e Comprar vêm desativados em todos os jogos daquela empresa, até pagar o mês ou devolver.
- **Pagamento**: quem marca o mês pago é o dono do jogo ou um admin, na tela de Aluguéis, nunca quem alugou. Não há cobrança de verdade, só o registro. Com um mês pago que ainda não começou, o botão do próximo mês vem desativado.
- **Ações sem volta** (comprar, devolver, cancelar, registrar pagamento, retirar anúncio, remover membro) pedem confirmação: o primeiro clique troca o texto do botão, e só o segundo clique, em até 5 segundos, executa.
- Os **preços** seguem as regras da API: pelo menos uma modalidade, valores maiores que zero com até 2 casas, e a venda maior que o aluguel.
- A **capa** vem do RAWG. Sem capa (ou se a imagem não carregar), o cartão mostra um degradê azul com a inicial do jogo. A capa enviada pelo dono fica para o PR de `PUT /games/:id/cover`.
- **Sessão vencida** (3 horas): a próxima ação leva de volta para a tela de entrada, com o aviso.

## Segurança

- O texto que vem da API entra na página sempre como texto, nunca como HTML: um nome com `<script>` aparece escrito e não roda.
- O cookie de sessão é `HttpOnly`: o JavaScript da página nem consegue lê-lo.
- A API manda uma `Content-Security-Policy` que só deixa rodar scripts do próprio endereço (ver [Decisões do site](../api/README.md#decisões-do-site)).
- A chave do RAWG fica só no servidor: a busca passa pela API (`GET /rawg/games`).

## Organização dos arquivos

| Arquivo | Para que serve |
|---|---|
| [index.html](index.html) | Estrutura das telas |
| [css/styles.css](css/styles.css) | Estilos, com cores e espaçamentos em variáveis no `:root` |
| [js/app.js](js/app.js) | Ponto de entrada: quem está logado, troca das telas e das seções, erros que valem para todas |
| [js/api.js](js/api.js) | Todas as chamadas HTTP para a API |
| [js/regras.js](js/regras.js) | Regras de tela, sem DOM: situação de cada jogo, ações de cada aluguel, leitura dos preços, mensagens de erro |
| [js/dom.js](js/dom.js) | Ajudantes para montar a tela (elementos, paginação, botão com confirmação, capa) |
| [js/formato.js](js/formato.js) | Reais, datas e plural em português |
| [js/entrada.js](js/entrada.js) | Telas de entrar, criar conta e escolher a empresa |
| [js/vitrine.js](js/vitrine.js) | Vitrine e cartões dos jogos |
| [js/anunciar.js](js/anunciar.js) | Busca no RAWG e anúncio |
| [js/alugueis.js](js/alugueis.js), [js/compras.js](js/compras.js), [js/membros.js](js/membros.js) | As outras seções |
| [tests/](tests/) | Testes das regras e das chamadas HTTP, sem navegador |

As pastas [src/](src/) continuam reservadas para quando o site passar a usar um framework.

## Testes

```bash
npm test   # nesta pasta; não precisa instalar nada
```

Os testes rodam no Node (`node --test`) e cobrem os módulos que não mexem na tela: [regras.js](js/regras.js) e [api.js](js/api.js), este com um `fetch` falso no lugar da rede. Os testes da API conferem que a página, o CSS e os scripts são servidos com os cabeçalhos de segurança.
