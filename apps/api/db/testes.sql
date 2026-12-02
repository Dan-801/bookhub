-- STAYVILE: consultas de conferência e erros de propósito
--
-- Rode depois do schema.sql e do seed.sql, um bloco por vez.
-- Os blocos da parte B DEVEM dar erro: é assim que se vê o banco se protegendo.

-- ===========================================================================
-- A. CONSULTAS (JOIN)
-- ===========================================================================

-- A1. Vitrine: jogos ativos, dono e o que cada um oferece
SELECT g.name AS jogo, u.name AS dono, g.rental_price AS aluguel_mes, g.sale_price AS venda
FROM games AS g
INNER JOIN users AS u ON g.owner_id = u.id
WHERE g.deleted_at IS NULL
ORDER BY g.name;

-- A2. Aluguéis em aberto, com prazo e situação (atraso é calculado, não gravado)
SELECT u.name AS quem_alugou, g.name AS jogo, l.loaned_at, l.due_at,
       IF(l.due_at < NOW(), 'atrasado', 'no prazo') AS situacao
FROM loans AS l
JOIN users AS u ON l.user_id = u.id
JOIN games AS g ON l.game_id = g.id
WHERE l.returned_at IS NULL
ORDER BY l.due_at;

-- A3. Usuários suspensos (têm aluguel atrasado)
SELECT DISTINCT u.name, u.email
FROM users AS u
JOIN loans AS l ON l.user_id = u.id
WHERE l.returned_at IS NULL AND l.due_at < NOW();

-- A4. Compras, indicando as que vieram de um aluguel
SELECT u.name AS comprador, g.name AS jogo, p.sale_price,
       IF(p.loan_id IS NULL, 'compra direta', 'veio do aluguel') AS origem
FROM purchases AS p
JOIN users AS u ON p.user_id = u.id
JOIN games AS g ON p.game_id = g.id;

-- A5. LEFT JOIN: jogos que nunca foram alugados
SELECT g.name
FROM games AS g
LEFT JOIN loans AS l ON l.game_id = g.id
WHERE l.id IS NULL;

-- A6. LEFT JOIN: usuários que nunca alugaram nem compraram
SELECT u.name
FROM users AS u
LEFT JOIN loans     AS l ON l.user_id = u.id
LEFT JOIN purchases AS p ON p.user_id = u.id
WHERE l.id IS NULL AND p.id IS NULL;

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

-- B7. Coluna gerada: o prazo não se digita -> ERROR 3105 (due_at é sempre +30 dias)
INSERT INTO loans (user_id, game_id, rental_price, due_at)
SELECT u.id, g.id, 9.90, NOW() FROM users u, games g
WHERE u.email = 'carla@example.com' AND g.name = 'Stardew Valley';

-- ===========================================================================
-- C. UPDATE SEGURO: confira com SELECT, depois atualize pelo id
-- ===========================================================================

-- C1. Ver o aluguel atrasado do Bruno (copie o id que aparecer)
SELECT l.id, g.name, l.due_at
FROM loans l JOIN games g ON g.id = l.game_id JOIN users u ON u.id = l.user_id
WHERE u.email = 'bruno@example.com' AND l.returned_at IS NULL;

-- C2. Devolver pelo id (troque o texto pelo id do C1)
-- UPDATE loans SET returned_at = NOW() WHERE id = 'cole-o-id-aqui';
