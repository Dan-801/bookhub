-- STAYVILE: consultas de conferência e erros de propósito
--
-- Rode depois do schema.sql e do seed.sql, um bloco por vez.
-- Os blocos da parte B DEVEM dar erro: é assim que se vê o banco se protegendo.

-- ===========================================================================
-- A. CONSULTAS (JOIN)
-- ===========================================================================

-- A1. Vitrine: jogos ativos, dono e o que cada um oferece
SELECT g.name AS jogo, u.name AS dono, g.rental_price AS mensalidade, g.sale_price AS venda
FROM games AS g
INNER JOIN users AS u ON g.owner_id = u.id
WHERE g.deleted_at IS NULL
ORDER BY g.name;

-- A2. Aluguéis com status calculado (view loans_status, ADR 0005)
SELECT u.name AS quem_alugou, g.name AS jogo, s.months_paid AS meses_pagos,
       s.paid_until AS vencimento, s.renewal_deadline AS prazo, s.status
FROM loans_status AS s
JOIN users AS u ON s.user_id = u.id
JOIN games AS g ON s.game_id = g.id
ORDER BY s.loaned_at;

-- A3. Usuários suspensos (algum aluguel com pagamento em atraso)
SELECT DISTINCT u.name, u.email
FROM users AS u
JOIN loans_status AS s ON s.user_id = u.id
WHERE s.status = 'payment_overdue';

-- A4. Mensalidades pagas, com quem marcou o pagamento
SELECT g.name AS jogo, u.name AS quem_alugou, p.period_number AS mes,
       p.period_start AS inicio, p.period_end AS vencimento, p.amount AS valor,
       m.name AS marcado_por
FROM loan_payments AS p
JOIN loans AS l ON p.loan_id = l.id
JOIN users AS u ON l.user_id = u.id
JOIN games AS g ON l.game_id = g.id
JOIN users AS m ON p.marked_by = m.id
ORDER BY p.paid_at;

-- A5. Compras, indicando as que vieram de um aluguel
SELECT u.name AS comprador, g.name AS jogo, p.sale_price,
       IF(p.loan_id IS NULL, 'compra direta', 'veio do aluguel') AS origem
FROM purchases AS p
JOIN users AS u ON p.user_id = u.id
JOIN games AS g ON p.game_id = g.id;

-- A6. LEFT JOIN: jogos que nunca foram alugados
SELECT g.name
FROM games AS g
LEFT JOIN loans AS l ON l.game_id = g.id
WHERE l.id IS NULL;

-- A7. LEFT JOIN: usuários que nunca alugaram nem compraram
SELECT u.name
FROM users AS u
LEFT JOIN loans     AS l ON l.user_id = u.id
LEFT JOIN purchases AS p ON p.user_id = u.id
WHERE l.id IS NULL AND p.id IS NULL;

-- A8. N:N: cada jogo com os seus gêneros
SELECT g.name AS jogo, GROUP_CONCAT(ge.name ORDER BY ge.name SEPARATOR ', ') AS generos
FROM games AS g
LEFT JOIN game_genres AS gg ON gg.game_id = g.id
LEFT JOIN genres AS ge ON ge.id = gg.genre_id
GROUP BY g.id, g.name
ORDER BY g.name;

-- A9. Gêneros com a quantidade de jogos, incluindo os que têm zero
SELECT ge.name AS genero, COUNT(gg.game_id) AS jogos
FROM genres AS ge
LEFT JOIN game_genres AS gg ON gg.genre_id = ge.id
GROUP BY ge.id, ge.name
ORDER BY jogos DESC, ge.name;

-- ===========================================================================
-- B. ERROS DE PROPÓSITO (cada um deve falhar)
-- ===========================================================================

-- B1. FK: dono que não existe -> ERROR 1452 (fk_games_owner)
INSERT INTO games (owner_id, rawg_id, name, rental_price)
VALUES ('00000000-0000-0000-0000-000000000000', 1, 'Jogo fantasma', 5.00);

-- B2. FK: apagar usuário que tem jogos e aluguéis -> ERROR 1451 (RESTRICT)
DELETE FROM users WHERE email = 'dani@example.com';

-- B3. CHECK: anúncio sem nenhum preço -> ERROR 3819 (chk_games_oferta)
INSERT INTO games (owner_id, rawg_id, name)
SELECT id, 2, 'Sem preço' FROM users WHERE email = 'dani@example.com';

-- B4. CHECK: venda menor que o aluguel -> ERROR 3819 (chk_games_venda_maior)
INSERT INTO games (owner_id, rawg_id, name, rental_price, sale_price)
SELECT id, 3, 'Venda barata', 20.00, 10.00 FROM users WHERE email = 'dani@example.com';

-- B5. UNIQUE: segundo aluguel aberto do mesmo jogo -> ERROR 1062 (uq_loans_um_aberto)
INSERT INTO loans (user_id, game_id, rental_price)
SELECT u.id, g.id, 7.50 FROM users u, games g
WHERE u.email = 'bruno@example.com' AND g.name = 'Stardew Valley';

-- B6. UNIQUE: comprar o mesmo jogo duas vezes -> ERROR 1062 (uq_purchases_user_game)
INSERT INTO purchases (user_id, game_id, sale_price)
SELECT u.id, g.id, 59.90 FROM users u, games g
WHERE u.email = 'bruno@example.com' AND g.name = 'Celeste';

-- B7. UNIQUE: pagar duas vezes o mesmo mês -> ERROR 1062 (uq_loan_payments_mes)
INSERT INTO loan_payments (loan_id, period_number, period_start, amount, marked_by)
SELECT l.id, 1, NOW(), 7.50, l.user_id FROM loans l JOIN users u ON u.id = l.user_id
WHERE u.email = 'carla@example.com' AND l.returned_at IS NULL;

-- B8. Coluna gerada: o vencimento do mês não se digita -> ERROR 3105 (period_end é sempre +30 dias)
INSERT INTO loan_payments (loan_id, period_number, period_start, period_end, amount, marked_by)
SELECT l.id, 2, NOW(), NOW(), 7.50, l.user_id FROM loans l JOIN users u ON u.id = l.user_id
WHERE u.email = 'carla@example.com' AND l.returned_at IS NULL;

-- B9. Coluna gerada: a sessão não ganha prazo maior -> ERROR 3105 (expires_at é sempre +3 horas)
INSERT INTO sessions (user_id, token_hash, expires_at)
SELECT id, REPEAT('a', 64), NOW() + INTERVAL 1 YEAR FROM users WHERE email = 'eva@example.com';

-- B10. FK: apagar gênero ligado a algum jogo -> ERROR 1451 (fk_gg_genre, RESTRICT)
DELETE FROM genres WHERE rawg_id = 51;

-- B11. UNIQUE: o mesmo gênero do RAWG duas vezes -> ERROR 1062 (uq_genres_rawg)
INSERT INTO genres (rawg_id, name) VALUES (4, 'Ação de novo');

-- ===========================================================================
-- C. UPDATE SEGURO: confira com SELECT, depois atualize pelo id
-- ===========================================================================

-- C1. Ver o aluguel do Bruno com pagamento em atraso (copie o loan_id)
SELECT s.loan_id, g.name, s.paid_until, s.status
FROM loans_status s JOIN games g ON g.id = s.game_id JOIN users u ON u.id = s.user_id
WHERE u.email = 'bruno@example.com' AND s.status = 'payment_overdue';

-- C2. Devolver pelo id (troque o texto pelo loan_id do C1). Isso acaba com a suspensão.
-- UPDATE loans SET returned_at = NOW() WHERE id = 'cole-o-id-aqui';
