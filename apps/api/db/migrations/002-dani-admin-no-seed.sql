-- Migração 002 (13/12/2026): só admin anuncia jogo.
--
-- A regra nova (POST /games só para admin) vale para anúncios novos. No seed, a
-- Dani anuncia os jogos das duas empresas, então ela passa a ser admin nelas.
--
-- Só faz sentido num banco com os dados do seed.sql (o MySQL local e o danidev).
-- Um banco novo, criado com o seed.sql atual, já nasce assim. Rodar de novo não
-- muda nada.

UPDATE company_users AS cu
JOIN users AS u ON u.id = cu.user_id
JOIN companies AS c ON c.id = cu.company_id
SET cu.role = 'admin'
WHERE u.email = 'dani@example.com'
  AND c.name IN ('Locadora Pixel', 'Clube do Cartucho');
