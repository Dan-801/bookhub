-- STAYVILE: dados de exemplo (só para desenvolvimento)
--
-- Rode depois do schema.sql, conectado ao banco `danidev`, com o banco vazio.
-- Os ids são fixos (1, 2, 3...) para que as consultas do testes.sql e as
-- referências abaixo fiquem fáceis de ler. O AUTO_INCREMENT continua do maior id.
--
-- Os password_hash abaixo NÃO são senhas de verdade: são marcadores. Ninguém
-- consegue logar com eles. Usuários reais nascem pela rota POST /users.
--
-- rawg_id, data de lançamento e capa (background_image) dos jogos conferidos
-- na API do RAWG (GET /api/games/{slug}, via Postman) em 02/12/2026.
-- Gêneros: os 19 do RAWG (GET /api/genres, via Postman, 02/12/2026), com o nome
-- traduzido para português. O rawg_id é o do RAWG.
--
-- Duas empresas (ADR 0009). Carla, Dani e Bruno participam das duas, com papéis
-- diferentes: Carla é member na Pixel e admin no Cartucho. Só admin anuncia jogo,
-- então a Dani, que anuncia nas duas, é admin nas duas.
--
--                       Locadora Pixel (1)   Clube do Cartucho (2)
--   Admin STAYVILE (1)  admin                -
--   Dani (2)            admin                admin
--   Bruno (3)           member               member
--   Carla (4)           member               admin
--   Eva (5)             member               -
--
-- Um exemplo de cada status de aluguel (ADR 0005):
--   Pixel:    Carla + Stardew Valley  -> active           (1º mês pago há 5 dias)
--             Eva   + Hollow Knight   -> pending_payment  (inscrita, nada pago)
--             Bruno + Stardew Valley  -> payment_overdue  (mês venceu há 10 dias, sem pagar
--                                                          nem devolver: Bruno está suspenso na Pixel)
--             Carla + Hollow Knight   -> returned         (alugou e depois comprou)
--   Cartucho: Bruno + Celeste         -> active           (Bruno não está suspenso no Cartucho:
--                                                          a suspensão é por empresa)

-- 1º nível: empresas
INSERT INTO companies (id, name) VALUES
  (1, 'Locadora Pixel'),
  (2, 'Clube do Cartucho');

-- 1º nível: usuários (sem papel: o papel é por empresa, em company_users)
INSERT INTO users (id, name, email, password_hash) VALUES
  (1, 'Admin STAYVILE', 'admin@stayvile.dev', 'seed-sem-login'),
  (2, 'Dani',           'dani@example.com',   'seed-sem-login'),
  (3, 'Bruno',          'bruno@example.com',  'seed-sem-login'),
  (4, 'Carla',          'carla@example.com',  'seed-sem-login'),
  (5, 'Eva',            'eva@example.com',    'seed-sem-login');

-- 1º nível: os 19 gêneros do RAWG, com nome em português (de todas as empresas)
INSERT INTO genres (rawg_id, name) VALUES
  (4,  'Ação'),
  (51, 'Indie'),
  (3,  'Aventura'),
  (5,  'RPG'),
  (10, 'Estratégia'),
  (2,  'Tiro'),
  (40, 'Casual'),
  (14, 'Simulação'),
  (7,  'Quebra-cabeça'),
  (11, 'Arcade'),
  (83, 'Plataforma'),
  (59, 'MMO'),
  (1,  'Corrida'),
  (15, 'Esportes'),
  (6,  'Luta'),
  (19, 'Família'),
  (28, 'Tabuleiro'),
  (17, 'Cartas'),
  (34, 'Educativo');

-- 2º nível: quem participa de cada empresa, e com qual papel
INSERT INTO company_users (id, company_id, user_id, role) VALUES
  (1, 1, 1, 'admin'),   -- Pixel: Admin STAYVILE
  (2, 1, 2, 'admin'),   -- Pixel: Dani (anuncia os jogos)
  (3, 1, 3, 'member'),  -- Pixel: Bruno
  (4, 1, 4, 'member'),  -- Pixel: Carla
  (5, 1, 5, 'member'),  -- Pixel: Eva
  (6, 2, 4, 'admin'),   -- Cartucho: Carla
  (7, 2, 2, 'admin'),   -- Cartucho: Dani (anuncia o Celeste)
  (8, 2, 3, 'member');  -- Cartucho: Bruno

-- 3º nível: jogos. Na Pixel, os três jogos da página, anunciados pela Dani.
-- No Cartucho, a Dani anuncia de novo o Celeste: é outro anúncio, de outra empresa.
INSERT INTO games (id, company_id, owner_id, rawg_id, name, released_at, cover_url, rental_price, sale_price) VALUES
  (1, 1, 2, 9767,  'Hollow Knight',  '2017-02-23',
   'https://media.rawg.io/media/games/4cf/4cfc6b7f1850590a4634b08bfab308ab.jpg', 9.90, 79.90),  -- aluga e vende
  (2, 1, 2, 654,   'Stardew Valley', '2016-02-25',
   'https://media.rawg.io/media/games/713/713269608dc8f2f40f5a670a14b2de94.jpg', 7.50, NULL),   -- só aluga
  (3, 1, 2, 22121, 'Celeste',        '2018-01-25',
   'https://media.rawg.io/media/games/594/59487800889ebac294c7c2c070d02356.jpg', NULL, 59.90),  -- só vende
  (4, 2, 2, 22121, 'Celeste',        '2018-01-25',
   'https://media.rawg.io/media/games/594/59487800889ebac294c7c2c070d02356.jpg', 5.90, 49.90);  -- Cartucho

-- 4º nível: gêneros de cada jogo, como vêm do RAWG
--   Hollow Knight:  Ação, Indie, Plataforma
--   Stardew Valley: RPG, Simulação, Indie
--   Celeste:        Indie, Plataforma (nas duas empresas)
INSERT INTO game_genres (game_id, genre_id)
SELECT g.id, ge.id
FROM games AS g
JOIN genres AS ge
  ON (g.rawg_id, ge.rawg_id) IN ((9767, 4), (9767, 51), (9767, 83),
                                 (654, 5), (654, 14), (654, 51),
                                 (22121, 51), (22121, 83));

-- 4º nível: inscrições de aluguel
INSERT INTO loans (id, company_id, user_id, game_id, loaned_at, returned_at, rental_price) VALUES
  (1, 1, 4, 1, NOW() - INTERVAL 10 DAY, NOW() - INTERVAL 2 DAY, 9.90),  -- Pixel: Carla + Hollow Knight
  (2, 1, 3, 2, NOW() - INTERVAL 40 DAY, NULL, 7.50),                    -- Pixel: Bruno + Stardew Valley
  (3, 1, 4, 2, NOW() - INTERVAL 5 DAY,  NULL, 7.50),                    -- Pixel: Carla + Stardew Valley
  (4, 1, 5, 1, NOW() - INTERVAL 1 DAY,  NULL, 9.90),                    -- Pixel: Eva + Hollow Knight
  (5, 2, 3, 4, NOW() - INTERVAL 3 DAY,  NULL, 5.90);                    -- Cartucho: Bruno + Celeste

-- 5º nível: meses pagos. Na Pixel, marcados pela Dani (dona dos jogos).
-- No Cartucho, pela Carla (admin da empresa).
INSERT INTO loan_payments (company_id, loan_id, period_number, period_start, amount, paid_at, marked_by) VALUES
  (1, 1, 1, NOW() - INTERVAL 10 DAY, 9.90, NOW() - INTERVAL 10 DAY, 2),
  (1, 2, 1, NOW() - INTERVAL 40 DAY, 7.50, NOW() - INTERVAL 40 DAY, 2),
  (1, 3, 1, NOW() - INTERVAL 5 DAY,  7.50, NOW() - INTERVAL 5 DAY,  2),
  (2, 5, 1, NOW() - INTERVAL 3 DAY,  5.90, NOW() - INTERVAL 3 DAY,  4);

-- 5º nível: compras (todas na Pixel)
INSERT INTO purchases (company_id, user_id, game_id, loan_id, purchased_at, sale_price) VALUES
  (1, 4, 1, 1,    NOW() - INTERVAL 2 DAY,  79.90),  -- Carla: veio do aluguel
  (1, 3, 3, NULL, NOW() - INTERVAL 50 DAY, 59.90);  -- Bruno: compra direta
