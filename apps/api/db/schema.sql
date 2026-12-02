-- STAYVILE: estrutura do banco (MySQL 8.4)
--
-- Rode conectado ao banco `danidev`, que o EasyPanel cria junto com o serviço.
-- O script não tem CREATE DATABASE porque o usuário do serviço não tem
-- permissão para criar bancos. Só o root tem.
--
-- Ordem: pai antes do filho.
--   1º users, genres          (não dependem de ninguém)
--   2º sessions, games        (dependem de users)
--   3º game_genres, loans     (dependem de games)
--   4º purchases              (depende de loans)
--
-- Para recriar do zero, apague na ordem inversa (ver o fim do arquivo).
-- Datas e horas são gravadas em UTC; a conversão para o fuso fica na API.

-- ---------------------------------------------------------------------------
-- 1. TABELAS SEM DEPENDÊNCIA
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id            CHAR(36)     NOT NULL DEFAULT (UUID()),
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,                 -- só o hash, nunca a senha
  role          ENUM('member', 'admin') NOT NULL DEFAULT 'member',
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at    DATETIME     NULL,                     -- conta desativada
  CONSTRAINT pk_users PRIMARY KEY (id),
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT chk_users_name CHECK (name <> '')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE genres (
  id         CHAR(36)    NOT NULL DEFAULT (UUID()),
  rawg_id    INT         NOT NULL,
  name       VARCHAR(80) NOT NULL,
  created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT pk_genres PRIMARY KEY (id),
  CONSTRAINT uq_genres_rawg UNIQUE (rawg_id)            -- o mesmo gênero do RAWG não duplica
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 2. TABELAS QUE DEPENDEM DE users
-- ---------------------------------------------------------------------------

-- Sessão de login guardada no banco. O cookie leva um token aleatório gerado
-- pela API; aqui fica só o hash SHA-256 dele, para que um vazamento do banco
-- não entregue sessões válidas.
CREATE TABLE sessions (
  id           CHAR(36) NOT NULL DEFAULT (UUID()),
  user_id      CHAR(36) NOT NULL,
  token_hash   CHAR(64) NOT NULL,                      -- SHA-256 em hexadecimal
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at   DATETIME NOT NULL,                      -- duração decidida na API
  CONSTRAINT pk_sessions PRIMARY KEY (id),
  CONSTRAINT uq_sessions_token UNIQUE (token_hash),
  CONSTRAINT chk_sessions_expira CHECK (expires_at > created_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE           -- sessão sem usuário não tem sentido
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Jogo anunciado por um usuário. Preço vazio = modalidade não oferecida.
CREATE TABLE games (
  id           CHAR(36)      NOT NULL DEFAULT (UUID()),
  owner_id     CHAR(36)      NOT NULL,                 -- quem anunciou
  rawg_id      INT           NOT NULL,
  name         VARCHAR(200)  NOT NULL,
  released_at  DATE          NULL,
  cover_url    VARCHAR(500)  NULL,
  rental_price DECIMAL(10,2) NULL,                     -- por mês; vazio = não aluga
  sale_price   DECIMAL(10,2) NULL,                     -- vitalício; vazio = não vende
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at   DATETIME      NULL,                     -- anúncio retirado
  CONSTRAINT pk_games PRIMARY KEY (id),
  CONSTRAINT uq_games_owner_rawg UNIQUE (owner_id, rawg_id),
  CONSTRAINT chk_games_name CHECK (name <> ''),
  CONSTRAINT chk_games_rental CHECK (rental_price > 0),
  CONSTRAINT chk_games_sale CHECK (sale_price > 0),
  CONSTRAINT chk_games_oferta CHECK (rental_price IS NOT NULL OR sale_price IS NOT NULL),
  CONSTRAINT chk_games_venda_maior CHECK (
    rental_price IS NULL OR sale_price IS NULL OR sale_price > rental_price
  ),
  CONSTRAINT fk_games_owner FOREIGN KEY (owner_id)
    REFERENCES users (id) ON DELETE RESTRICT          -- conta é desativada, não apagada
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 3. TABELAS QUE DEPENDEM DE games
-- ---------------------------------------------------------------------------

CREATE TABLE game_genres (
  game_id  CHAR(36) NOT NULL,
  genre_id CHAR(36) NOT NULL,
  CONSTRAINT pk_game_genres PRIMARY KEY (game_id, genre_id),
  CONSTRAINT fk_gg_game FOREIGN KEY (game_id)
    REFERENCES games (id) ON DELETE CASCADE,          -- a ligação não vale nada sem o jogo
  CONSTRAINT fk_gg_genre FOREIGN KEY (genre_id)
    REFERENCES genres (id) ON DELETE RESTRICT         -- não exclui gênero em uso (ver rotas)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Um registro por aluguel. Aluguel é histórico: não tem deleted_at.
CREATE TABLE loans (
  id           CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id      CHAR(36)      NOT NULL,                 -- quem alugou
  game_id      CHAR(36)      NOT NULL,
  loaned_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Prazo calculado pelo próprio banco: sempre 30 dias depois do aluguel.
  due_at       DATETIME      AS (loaned_at + INTERVAL 30 DAY) STORED,
  returned_at  DATETIME      NULL,                     -- vazio = ainda alugado
  rental_price DECIMAL(10,2) NOT NULL,                 -- valor do dia do aluguel
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- 1 enquanto o aluguel está aberto, NULL depois da devolução. O UNIQUE abaixo
  -- aceita vários NULL, então só barra um segundo aluguel aberto do mesmo jogo
  -- para o mesmo usuário. É o jeito do MySQL, que não tem índice parcial.
  open_flag    TINYINT       AS (IF(returned_at IS NULL, 1, NULL)) STORED,
  CONSTRAINT pk_loans PRIMARY KEY (id),
  CONSTRAINT uq_loans_um_aberto UNIQUE (user_id, game_id, open_flag),
  CONSTRAINT chk_loans_price CHECK (rental_price > 0),
  CONSTRAINT chk_loans_devolucao CHECK (returned_at IS NULL OR returned_at >= loaned_at),
  CONSTRAINT fk_loans_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT,         -- histórico não pode sumir
  CONSTRAINT fk_loans_game FOREIGN KEY (game_id)
    REFERENCES games (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 4. TABELA QUE DEPENDE DE loans
-- ---------------------------------------------------------------------------

-- Um registro por compra. Compra é vitalícia e não muda.
CREATE TABLE purchases (
  id           CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id      CHAR(36)      NOT NULL,                 -- quem comprou
  game_id      CHAR(36)      NOT NULL,
  loan_id      CHAR(36)      NULL,                     -- aluguel que a compra encerrou
  purchased_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sale_price   DECIMAL(10,2) NOT NULL,                 -- valor do dia da compra
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_purchases PRIMARY KEY (id),
  CONSTRAINT uq_purchases_user_game UNIQUE (user_id, game_id),   -- compra uma vez só
  CONSTRAINT uq_purchases_loan UNIQUE (loan_id),
  CONSTRAINT chk_purchases_price CHECK (sale_price > 0),
  CONSTRAINT fk_purchases_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_purchases_game FOREIGN KEY (game_id)
    REFERENCES games (id) ON DELETE RESTRICT,
  CONSTRAINT fk_purchases_loan FOREIGN KEY (loan_id)
    REFERENCES loans (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- PARA RECRIAR DO ZERO (apaga tudo, use só em desenvolvimento)
-- ---------------------------------------------------------------------------
-- DROP TABLE IF EXISTS purchases, loans, game_genres, games, sessions, genres, users;
