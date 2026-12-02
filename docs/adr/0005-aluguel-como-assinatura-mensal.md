# ADR 0005 - Aluguel como assinatura mensal

## Status
Aceito. Substitui a regra de "30 dias fixos com suspensão por atraso" registrada na modelagem, nas rotas e no ADR 0002 (coluna gerada `loans.due_at`).

## Contexto
Até aqui, o aluguel durava 30 dias fixos a partir do dia em que foi feito. Quem passava do prazo sem devolver ficava suspenso, sem poder alugar nem comprar.

Em 02/12/2026 a regra mudou. O aluguel virou uma **assinatura mensal**: o jogo continua com o usuário enquanto ele paga os meses, e o que suspende é a **falta de pagamento**, não o atraso na devolução.

Restrições:

- O pagamento de verdade (cartão, Pix) continua fora do MVP.
- O histórico de aluguéis e pagamentos não pode sumir.

## Decisão
**O aluguel é uma inscrição com mensalidades. Cada mês pago é uma linha em `loan_payments`.**

1. O usuário **se inscreve** no aluguel (`loans`). O aluguel nasce **aguardando pagamento** e ainda não dá acesso ao jogo.
2. O dono do jogo ou um admin **registra o pagamento** de cada mês. O pagamento do 1º mês é o que faz o aluguel contar como "alugado com sucesso".
3. Cada mês pago vale **30 dias**. O 1º mês começa quando é pago, e cada mês seguinte começa quando o anterior termina, sem buracos.
4. Até **3 dias antes do vencimento** do mês pago, o usuário precisa **pagar o mês seguinte ou devolver o jogo**.
5. Se não fizer nenhum dos dois, o aluguel fica **com pagamento em atraso** e **o usuário fica suspenso**: não aluga nem compra nenhum jogo, **nem o próprio jogo do aluguel em atraso**, até pagar ou devolver.
6. Passar do vencimento por si só não suspende. O que suspende é não ter decidido (pagar ou devolver) até o prazo.

O status do aluguel e a suspensão do usuário são **calculados**, não gravados:

| Status | Quando |
|---|---|
| `pending_payment` | Inscrito, nenhum mês pago, não encerrado |
| `active` | Tem mês pago e ainda não chegou o prazo (vencimento − 3 dias) |
| `payment_overdue` | Chegou o prazo sem o mês seguinte pago e sem devolução |
| `returned` | Devolvido, cancelado ou convertido em compra (`returned_at` preenchido) |

Usuário suspenso = tem algum aluguel `payment_overdue`.

Premissas adotadas (podem mudar):

- O 1º mês ainda não pago não suspende. O aluguel só fica pendente, e o usuário pode cancelar.
- A mensalidade é o `rental_price` do jogo no dia da inscrição, copiada para o aluguel. Se o dono mudar o preço depois, os aluguéis em andamento continuam com o valor da inscrição.
- Devolver encerra o acesso na hora. Não há reembolso do mês já pago, porque reembolso está fora do MVP.
- Só dá para pagar um mês adiantado: não se registra um mês novo enquanto houver outro pago que ainda não começou.
- Quem paga atrasado não ganha dias de graça: o mês novo começa no vencimento do anterior, mesmo que o pagamento seja registrado depois.

## Alternativas consideradas
- **Manter 30 dias fixos com suspensão por atraso**
  - Prós: já estava modelado e no banco.
  - Contras: não é mais a regra do negócio. O jogo precisaria ser alugado de novo todo mês, sem histórico de renovação.
- **Uma coluna `paid_until` em `loans`**, sem tabela de pagamentos
  - Prós: menos uma tabela.
  - Contras: perde o histórico de quanto foi pago, quando e por quem cada mês foi marcado. Uma correção apagaria a anterior.
- **O próprio usuário marca o pagamento** (pagamento simulado)
  - Prós: dá para testar sem o dono.
  - Contras: o usuário se declararia pago sozinho. Com o dono ou admin marcando, a regra fica mais próxima de um pagamento confirmado.

## Consequências
- Entra a tabela `loan_payments` (`loan_id`, `period_number`, `period_start`, `period_end` gerado com +30 dias, `amount`, `paid_at`, `marked_by`). Saem `loans.due_at` e a regra dos 30 dias fixos.
- Entram as rotas `POST /loans/:id/payments` e `GET /loans/:id/payments`. Mudam `POST /loans` (inscrição), `GET /loans` (os novos status) e `POST /loans/:id/return` (também cancela a inscrição pendente).
- A página precisa mostrar a mensalidade, o vencimento, o prazo para pagar ou devolver e o aviso de suspensão.
- O banco `danidev` foi recriado com o schema novo, e os dados de exemplo foram carregados de novo.
