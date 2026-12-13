-- Migração 001 (13/12/2026): descrição dos jogos.
--
-- Para bancos criados com o schema.sql de antes desta data (o MySQL local e o
-- serviço danidev no EasyPanel). Um banco novo já nasce com a coluna: não rode
-- este arquivo depois do schema.sql atual.
--
-- A coluna aceita NULL: os jogos que já estavam anunciados ficam sem descrição
-- até rodar "npm run descricoes" (busca no RAWG só os que estão sem).
--
-- Rodar uma vez, no phpMyAdmin (aba SQL) ou no cliente mysql, com o banco certo
-- selecionado. Rodar de novo dá erro "Duplicate column name 'description'", sem
-- estragar nada.

ALTER TABLE games
  ADD COLUMN description TEXT NULL AFTER cover_url;
