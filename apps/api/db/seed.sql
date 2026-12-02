-- STAYVILE: dados de exemplo (só para desenvolvimento)
--
-- Rode depois do schema.sql, conectado ao banco `danidev`.
-- Os ids são gerados com UUID() e guardados em variáveis da sessão (@...),
-- então rode o arquivo inteiro de uma vez, na mesma conexão.
--
-- Os password_hash abaixo NÃO são senhas de verdade: são marcadores. Ninguém
-- consegue logar com eles. Usuários reais nascem pela rota POST /users.
--
-- rawg_id, data de lançamento e capa (background_image) dos jogos conferidos
-- na API do RAWG (GET /api/games/{slug}, via Postman) em 02/12/2026.
-- Gêneros: os 19 do RAWG (GET /api/genres, via Postman, 02/12/2026), com o nome
-- traduzido para português. O rawg_id é o do RAWG.
--
-- Um exemplo de cada status de aluguel (ADR 0005):
--   Carla  + Stardew Valley  -> active           (1º mês pago há 5 dias)
--   Eva    + Hollow Knight   -> pending_payment  (inscrita, nada pago)
--   Bruno  + Stardew Valley  -> payment_overdue  (mês venceu há 10 dias, sem pagar
--                                                 nem devolver: Bruno está suspenso)
--   Carla  + Hollow Knight   -> returned         (alugou e depois comprou)

-- 1º nível: usuários
SET @admin = UUID(), @dani = UUID(), @bruno = UUID(), @carla = UUID(), @eva = UUID();

INSERT INTO users (id, name, email, password_hash, role) VALUES
  (@admin, 'Admin STAYVILE', 'admin@stayvile.dev', 'seed-sem-login', 'admin'),
  (@dani,  'Dani',           'dani@example.com',   'seed-sem-login', 'member'),
  (@bruno, 'Bruno',          'bruno@example.com',  'seed-sem-login', 'member'),
  (@carla, 'Carla',          'carla@example.com',  'seed-sem-login', 'member'),
  (@eva,   'Eva',            'eva@example.com',    'seed-sem-login', 'member');

-- 1º nível: os 19 gêneros do RAWG, com nome em português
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

-- 2º nível: os três jogos da página, anunciados pela Dani
SET @hollow = UUID(), @stardew = UUID(), @celeste = UUID();

INSERT INTO games (id, owner_id, rawg_id, name, released_at, cover_url, rental_price, sale_price) VALUES
  (@hollow,  @dani, 9767,  'Hollow Knight',  '2017-02-23',
   'https://media.rawg.io/media/games/4cf/4cfc6b7f1850590a4634b08bfab308ab.jpg', 9.90, 79.90),  -- aluga e vende
  (@stardew, @dani, 654,   'Stardew Valley', '2016-02-25',
   'https://media.rawg.io/media/games/713/713269608dc8f2f40f5a670a14b2de94.jpg', 7.50, NULL),   -- só aluga
  (@celeste, @dani, 22121, 'Celeste',        '2018-01-25',
   'https://media.rawg.io/media/games/594/59487800889ebac294c7c2c070d02356.jpg', NULL, 59.90);  -- só vende

-- 3º nível: gêneros de cada jogo, como vêm do RAWG
--   Hollow Knight:  Ação, Indie, Plataforma
--   Stardew Valley: RPG, Simulação, Indie
--   Celeste:        Indie, Plataforma
INSERT INTO game_genres (game_id, genre_id)
SELECT g.id, ge.id
FROM games AS g
JOIN genres AS ge
  ON (g.rawg_id, ge.rawg_id) IN ((9767, 4), (9767, 51), (9767, 83),
                                 (654, 5), (654, 14), (654, 51),
                                 (22121, 51), (22121, 83))
WHERE g.owner_id = @dani;

-- 3º nível: inscrições de aluguel
SET @loan_carla_hk = UUID(), @loan_bruno_sv = UUID(), @loan_carla_sv = UUID(), @loan_eva_hk = UUID();

INSERT INTO loans (id, user_id, game_id, loaned_at, returned_at, rental_price) VALUES
  (@loan_carla_hk, @carla, @hollow,  NOW() - INTERVAL 10 DAY, NOW() - INTERVAL 2 DAY, 9.90),
  (@loan_bruno_sv, @bruno, @stardew, NOW() - INTERVAL 40 DAY, NULL, 7.50),
  (@loan_carla_sv, @carla, @stardew, NOW() - INTERVAL 5 DAY,  NULL, 7.50),
  (@loan_eva_hk,   @eva,   @hollow,  NOW() - INTERVAL 1 DAY,  NULL, 9.90);

-- 4º nível: meses pagos (marcados pela Dani, dona dos jogos)
INSERT INTO loan_payments (loan_id, period_number, period_start, amount, paid_at, marked_by) VALUES
  (@loan_carla_hk, 1, NOW() - INTERVAL 10 DAY, 9.90, NOW() - INTERVAL 10 DAY, @dani),
  (@loan_bruno_sv, 1, NOW() - INTERVAL 40 DAY, 7.50, NOW() - INTERVAL 40 DAY, @dani),
  (@loan_carla_sv, 1, NOW() - INTERVAL 5 DAY,  7.50, NOW() - INTERVAL 5 DAY,  @dani);

-- 4º nível: compras
INSERT INTO purchases (user_id, game_id, loan_id, purchased_at, sale_price) VALUES
  (@carla, @hollow,  @loan_carla_hk, NOW() - INTERVAL 2 DAY,  79.90),  -- veio do aluguel
  (@bruno, @celeste, NULL,           NOW() - INTERVAL 50 DAY, 59.90);  -- compra direta
