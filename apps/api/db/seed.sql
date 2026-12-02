-- STAYVILE: dados de exemplo (só para desenvolvimento)
--
-- Rode depois do schema.sql, conectado ao banco `danidev`.
-- Os ids são gerados com UUID() e guardados em variáveis da sessão (@...),
-- então rode o arquivo inteiro de uma vez, na mesma conexão.
--
-- Os password_hash abaixo NÃO são senhas de verdade: são marcadores. Ninguém
-- consegue logar com eles. Usuários reais nascem pela rota POST /auth/register.
--
-- rawg_id dos jogos conferido nas páginas do rawg.io em 02/12/2026.
-- Gêneros ficaram de fora: os ids do RAWG ainda não foram confirmados.

-- 1º nível: usuários
SET @admin = UUID(), @dani = UUID(), @bruno = UUID(), @carla = UUID();

INSERT INTO users (id, name, email, password_hash, role) VALUES
  (@admin, 'Admin STAYVILE', 'admin@stayvile.dev', 'seed-sem-login', 'admin'),
  (@dani,  'Dani',           'dani@example.com',   'seed-sem-login', 'member'),
  (@bruno, 'Bruno',          'bruno@example.com',  'seed-sem-login', 'member'),
  (@carla, 'Carla',          'carla@example.com',  'seed-sem-login', 'member');

-- 2º nível: os três jogos da página, anunciados pela Dani
SET @hollow = UUID(), @stardew = UUID(), @celeste = UUID();

INSERT INTO games (id, owner_id, rawg_id, name, rental_price, sale_price) VALUES
  (@hollow,  @dani, 9767,  'Hollow Knight',  9.90, 79.90),  -- aluga e vende
  (@stardew, @dani, 654,   'Stardew Valley', 7.50, NULL),   -- só aluga
  (@celeste, @dani, 22121, 'Celeste',        NULL, 59.90);  -- só vende

-- 3º nível: aluguéis
SET @loan_carla = UUID(), @loan_bruno = UUID();

INSERT INTO loans (id, user_id, game_id, loaned_at, returned_at, rental_price) VALUES
  -- Carla alugou Hollow Knight e depois comprou: o aluguel foi encerrado na compra
  (@loan_carla, @carla, @hollow,  NOW() - INTERVAL 10 DAY, NOW() - INTERVAL 2 DAY, 9.90),
  -- Bruno alugou Stardew Valley há 40 dias e não devolveu: está atrasado
  (@loan_bruno, @bruno, @stardew, NOW() - INTERVAL 40 DAY, NULL, 7.50);

-- 4º nível: compras
INSERT INTO purchases (user_id, game_id, loan_id, purchased_at, sale_price) VALUES
  (@carla, @hollow,  @loan_carla, NOW() - INTERVAL 2 DAY,  79.90),  -- veio do aluguel
  (@bruno, @celeste, NULL,        NOW() - INTERVAL 50 DAY, 59.90);  -- compra direta
