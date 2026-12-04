-- STAYVILE: consultas de conferência e erros de propósito
--
-- Rode depois do schema.sql e do seed.sql, um bloco por vez.
-- Os blocos da parte B DEVEM dar erro: é assim que se vê o banco se protegendo.
-- Ids do seed: empresas 1 = Locadora Pixel, 2 = Clube do Cartucho.
--              usuários 1 = Admin, 2 = Dani, 3 = Bruno, 4 = Carla, 5 = Eva.

-- ===========================================================================
-- A. CONSULTAS (JOIN)
-- ===========================================================================

-- A1. N:N usuários x empresas: quem participa de cada empresa, e com qual papel
SELECT c.name AS empresa, u.name AS usuario, cu.role AS papel
FROM company_users AS cu
JOIN companies AS c ON c.id = cu.company_id
JOIN users     AS u ON u.id = cu.user_id
WHERE cu.deleted_at IS NULL
ORDER BY c.name, cu.role, u.name;

-- A2. As empresas de cada usuário numa linha só (Carla: member na Pixel, admin no Cartucho)
SELECT u.name AS usuario,
       GROUP_CONCAT(CONCAT(c.name, ' (', cu.role, ')') ORDER BY c.name SEPARATOR ', ') AS empresas
FROM users AS u
JOIN company_users AS cu ON cu.user_id = u.id AND cu.deleted_at IS NULL
JOIN companies     AS c  ON c.id = cu.company_id
GROUP BY u.id, u.name
ORDER BY u.name;

-- A3. Vitrine de UMA empresa (é assim que a API consulta: sempre com company_id)
SELECT g.id, g.name AS jogo, u.name AS dono, g.rental_price AS mensalidade, g.sale_price AS venda
FROM games AS g
JOIN users AS u ON u.id = g.owner_id
WHERE g.company_id = 1 AND g.deleted_at IS NULL
ORDER BY g.name;

-- A4. Quanto cada empresa tem: membros, anúncios e aluguéis em aberto
SELECT c.name AS empresa,
       (SELECT COUNT(*) FROM company_users cu WHERE cu.company_id = c.id AND cu.deleted_at IS NULL) AS membros,
       (SELECT COUNT(*) FROM games g WHERE g.company_id = c.id AND g.deleted_at IS NULL)           AS anuncios,
       (SELECT COUNT(*) FROM loans l WHERE l.company_id = c.id AND l.returned_at IS NULL)          AS alugueis_abertos
FROM companies AS c
WHERE c.deleted_at IS NULL
ORDER BY c.name;

-- A5. Aluguéis com status calculado (view loans_status, ADR 0005), por empresa
SELECT c.name AS empresa, u.name AS quem_alugou, g.name AS jogo, s.months_paid AS meses_pagos,
       s.paid_until AS vencimento, s.renewal_deadline AS prazo, s.status
FROM loans_status AS s
JOIN companies AS c ON c.id = s.company_id
JOIN users     AS u ON u.id = s.user_id
JOIN games     AS g ON g.id = s.game_id
ORDER BY c.name, s.loaned_at;

-- A6. Suspensão por empresa: Bruno está suspenso na Pixel, mas não no Cartucho
SELECT c.name AS empresa, u.name AS usuario,
       EXISTS (SELECT 1 FROM loans_status s
               WHERE s.company_id = cu.company_id AND s.user_id = cu.user_id
                 AND s.status = 'payment_overdue') AS suspenso
FROM company_users AS cu
JOIN companies AS c ON c.id = cu.company_id
JOIN users     AS u ON u.id = cu.user_id
WHERE cu.deleted_at IS NULL
ORDER BY u.name, c.name;

-- A7. Mensalidades pagas, com quem marcou o pagamento
SELECT c.name AS empresa, g.name AS jogo, u.name AS quem_alugou, p.period_number AS mes,
       p.period_start AS inicio, p.period_end AS vencimento, p.amount AS valor,
       m.name AS marcado_por
FROM loan_payments AS p
JOIN companies AS c ON c.id = p.company_id
JOIN loans     AS l ON l.id = p.loan_id
JOIN users     AS u ON u.id = l.user_id
JOIN games     AS g ON g.id = l.game_id
JOIN users     AS m ON m.id = p.marked_by
ORDER BY p.paid_at;

-- A8. Compras, indicando as que vieram de um aluguel
SELECT c.name AS empresa, u.name AS comprador, g.name AS jogo, p.sale_price,
       IF(p.loan_id IS NULL, 'compra direta', 'veio do aluguel') AS origem
FROM purchases AS p
JOIN companies AS c ON c.id = p.company_id
JOIN users     AS u ON u.id = p.user_id
JOIN games     AS g ON g.id = p.game_id;

-- A9. LEFT JOIN: jogos que nunca foram alugados
SELECT c.name AS empresa, g.name AS jogo
FROM games AS g
JOIN companies AS c ON c.id = g.company_id
LEFT JOIN loans AS l ON l.game_id = g.id
WHERE l.id IS NULL;

-- A10. LEFT JOIN: membros que nunca alugaram nem compraram naquela empresa
SELECT c.name AS empresa, u.name AS usuario
FROM company_users AS cu
JOIN companies AS c ON c.id = cu.company_id
JOIN users     AS u ON u.id = cu.user_id
LEFT JOIN loans     AS l ON l.company_id = cu.company_id AND l.user_id = cu.user_id
LEFT JOIN purchases AS p ON p.company_id = cu.company_id AND p.user_id = cu.user_id
WHERE cu.deleted_at IS NULL AND l.id IS NULL AND p.id IS NULL
ORDER BY c.name, u.name;

-- A11. N:N jogos x gêneros: cada jogo com os seus gêneros
SELECT c.name AS empresa, g.name AS jogo,
       GROUP_CONCAT(ge.name ORDER BY ge.name SEPARATOR ', ') AS generos
FROM games AS g
JOIN companies AS c ON c.id = g.company_id
LEFT JOIN game_genres AS gg ON gg.game_id = g.id
LEFT JOIN genres      AS ge ON ge.id = gg.genre_id
GROUP BY g.id, c.name, g.name
ORDER BY c.name, g.name;

-- A12. Gêneros com a quantidade de jogos, incluindo os que têm zero
SELECT ge.name AS genero, COUNT(gg.game_id) AS jogos
FROM genres AS ge
LEFT JOIN game_genres AS gg ON gg.genre_id = ge.id
GROUP BY ge.id, ge.name
ORDER BY jogos DESC, ge.name;

-- ===========================================================================
-- B. ERROS DE PROPÓSITO (cada um deve falhar)
-- ===========================================================================

-- B1. FK: empresa que não existe -> ERROR 1452 (fk_cu_company)
INSERT INTO company_users (company_id, user_id) VALUES (999, 2);

-- B2. UNIQUE: o mesmo usuário duas vezes na mesma empresa -> ERROR 1062 (uq_company_users)
INSERT INTO company_users (company_id, user_id, role) VALUES (1, 2, 'admin');

-- B3. ENUM: papel que não existe -> ERROR 1265 (role só aceita member ou admin; vale no modo
--     estrito, que é o padrão do MySQL 8.4)
INSERT INTO company_users (company_id, user_id, role) VALUES (2, 5, 'owner');

-- B4. MULTI-TENANT: anunciar numa empresa da qual não é membro -> ERROR 1452 (fk_games_owner)
--     Eva (5) não participa do Cartucho (2).
INSERT INTO games (company_id, owner_id, rawg_id, name, rental_price) VALUES (2, 5, 1, 'Jogo da Eva', 5.00);

-- B5. MULTI-TENANT: alugar no Cartucho (2) um jogo da Pixel (game 1) -> ERROR 1452 (fk_loans_game)
--     Bruno é membro das duas empresas, mas o jogo e o aluguel precisam ser da mesma.
INSERT INTO loans (company_id, user_id, game_id, rental_price) VALUES (2, 3, 1, 9.90);

-- B6. MULTI-TENANT: pagamento marcado na Pixel (1) para um aluguel do Cartucho (loan 5) -> ERROR 1452 (fk_lp_loan)
INSERT INTO loan_payments (company_id, loan_id, period_number, period_start, amount, marked_by)
VALUES (1, 5, 2, NOW(), 5.90, 2);

-- B7. MULTI-TENANT: sessão numa empresa da qual a pessoa não é membro -> ERROR 1452 (fk_sessions_member)
INSERT INTO sessions (user_id, company_id, token_hash) VALUES (5, 2, REPEAT('b', 64));

-- B8. FK: apagar usuário que tem vínculos, jogos e aluguéis -> ERROR 1451 (RESTRICT)
DELETE FROM users WHERE id = 2;

-- B9. CHECK: anúncio sem nenhum preço -> ERROR 3819 (chk_games_oferta)
INSERT INTO games (company_id, owner_id, rawg_id, name) VALUES (1, 2, 2, 'Sem preço');

-- B10. CHECK: venda menor que o aluguel -> ERROR 3819 (chk_games_venda_maior)
INSERT INTO games (company_id, owner_id, rawg_id, name, rental_price, sale_price)
VALUES (1, 2, 3, 'Venda barata', 20.00, 10.00);

-- B11. UNIQUE: segundo aluguel aberto do mesmo jogo -> ERROR 1062 (uq_loans_um_aberto)
INSERT INTO loans (company_id, user_id, game_id, rental_price) VALUES (1, 3, 2, 7.50);

-- B12. UNIQUE: comprar o mesmo jogo duas vezes -> ERROR 1062 (uq_purchases_user_game)
INSERT INTO purchases (company_id, user_id, game_id, sale_price) VALUES (1, 3, 3, 59.90);

-- B13. UNIQUE: pagar duas vezes o mesmo mês -> ERROR 1062 (uq_loan_payments_mes)
INSERT INTO loan_payments (company_id, loan_id, period_number, period_start, amount, marked_by)
VALUES (1, 3, 1, NOW(), 7.50, 2);

-- B14. Coluna gerada: o vencimento do mês não se digita -> ERROR 3105 (period_end é sempre +30 dias)
INSERT INTO loan_payments (company_id, loan_id, period_number, period_start, period_end, amount, marked_by)
VALUES (1, 3, 2, NOW(), NOW(), 7.50, 2);

-- B15. Coluna gerada: a sessão não ganha prazo maior -> ERROR 3105 (expires_at é sempre +3 horas)
INSERT INTO sessions (user_id, company_id, token_hash, expires_at)
VALUES (5, 1, REPEAT('a', 64), NOW() + INTERVAL 1 YEAR);

-- B16. FK: apagar gênero ligado a algum jogo -> ERROR 1451 (fk_gg_genre, RESTRICT)
DELETE FROM genres WHERE rawg_id = 51;

-- B17. UNIQUE: o mesmo gênero do RAWG duas vezes -> ERROR 1062 (uq_genres_rawg)
INSERT INTO genres (rawg_id, name) VALUES (4, 'Ação de novo');

-- ===========================================================================
-- C. UPDATE SEGURO: confira com SELECT, depois atualize pelo id
-- ===========================================================================

-- C1. Ver o aluguel do Bruno com pagamento em atraso na Pixel (é o loan_id 2 do seed)
SELECT s.loan_id, g.name, s.paid_until, s.status
FROM loans_status s JOIN games g ON g.id = s.game_id
WHERE s.company_id = 1 AND s.user_id = 3 AND s.status = 'payment_overdue';

-- C2. Devolver pelo id e pela empresa. Isso acaba com a suspensão do Bruno na Pixel.
-- UPDATE loans SET returned_at = NOW() WHERE id = 2 AND company_id = 1;
