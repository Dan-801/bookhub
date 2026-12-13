-- STAYVILE: estrutura do banco (MySQL 8.4)
--
-- Rode conectado ao banco `danidev`, que o EasyPanel cria junto com o serviço.
-- O script não tem CREATE DATABASE porque o usuário do serviço não tem
-- permissão para criar bancos. Só o root tem.
--
-- Multi-tenant (ADR 0009): todas as empresas no mesmo banco. As tabelas de
-- dados levam company_id, e as FKs entre elas são compostas, com o company_id
-- junto, para o banco recusar dados misturados entre empresas.
-- Chaves: INT UNSIGNED AUTO_INCREMENT (ADR 0008).
--
-- Ordem: pai antes do filho.
--   1º companies, users, genres   (não dependem de ninguém)
--   2º company_users              (depende de companies e users)
--   3º sessions, games            (dependem de company_users)
--   4º game_genres, loans         (dependem de games)
--   5º loan_payments, purchases   (dependem de loans)
--
-- Para recriar do zero, apague na ordem inversa (ver o fim do arquivo).
-- Datas e horas são gravadas em UTC; a conversão para o fuso fica na API.

-- ---------------------------------------------------------------------------
-- 1. TABELAS SEM DEPENDÊNCIA
-- ---------------------------------------------------------------------------

-- Empresa (tenant): uma locadora, um clube ou uma loja que usa a STAYVILE.
CREATE TABLE companies (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(100) NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME     NULL,                       -- empresa desativada
  CONSTRAINT pk_companies PRIMARY KEY (id),
  CONSTRAINT chk_companies_name CHECK (name <> '')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Conta da pessoa. Não pertence a uma empresa: o vínculo e o papel ficam em
-- company_users. O e-mail é único no sistema todo.
CREATE TABLE users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,                 -- só o hash, nunca a senha
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at    DATETIME     NULL,                     -- conta desativada
  CONSTRAINT pk_users PRIMARY KEY (id),
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT chk_users_name CHECK (name <> '')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Gêneros do RAWG: catálogo de referência, igual para todas as empresas.
CREATE TABLE genres (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  rawg_id    INT          NOT NULL,
  name       VARCHAR(80)  NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT pk_genres PRIMARY KEY (id),
  CONSTRAINT uq_genres_rawg UNIQUE (rawg_id)            -- o mesmo gênero do RAWG não duplica
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 2. VÍNCULO ENTRE USUÁRIO E EMPRESA
-- ---------------------------------------------------------------------------

-- N:N entre users e companies, com o papel da pessoa em cada empresa.
-- Sair da empresa preenche deleted_at: a linha fica, porque aluguéis, compras e
-- anúncios antigos apontam para ela. Voltar reaproveita a mesma linha.
CREATE TABLE company_users (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  role       ENUM('member', 'admin') NOT NULL DEFAULT 'member',
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME     NULL,                       -- saiu ou foi removido da empresa
  CONSTRAINT pk_company_users PRIMARY KEY (id),
  -- Um vínculo por pessoa em cada empresa. As FKs compostas das outras tabelas
  -- apontam para esta chave.
  CONSTRAINT uq_company_users UNIQUE (company_id, user_id),
  CONSTRAINT fk_cu_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE RESTRICT,     -- empresa é desativada, não apagada
  CONSTRAINT fk_cu_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT          -- conta é desativada, não apagada
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 3. TABELAS QUE DEPENDEM DE company_users
-- ---------------------------------------------------------------------------

-- Sessão de login guardada no banco (ADR 0004). O cookie leva um token
-- aleatório gerado pela API; aqui fica só o hash SHA-256 dele, para que um
-- vazamento do banco não entregue sessões válidas.
-- company_id é a empresa ativa (ADR 0009). Vazio = logado, sem empresa escolhida.
CREATE TABLE sessions (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  company_id   INT UNSIGNED NULL,
  token_hash   CHAR(64)     NOT NULL,                  -- SHA-256 em hexadecimal
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Sessão vale 3 horas fixas a partir do login, sem renovar com o uso.
  expires_at   DATETIME AS (created_at + INTERVAL 3 HOUR) STORED,
  CONSTRAINT pk_sessions PRIMARY KEY (id),
  CONSTRAINT uq_sessions_token UNIQUE (token_hash),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,          -- sessão sem usuário não tem sentido
  -- A empresa ativa precisa ser uma empresa da pessoa. Com company_id vazio,
  -- o MySQL não confere esta FK.
  CONSTRAINT fk_sessions_member FOREIGN KEY (company_id, user_id)
    REFERENCES company_users (company_id, user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Jogo anunciado por um membro, dentro de uma empresa. Preço vazio = modalidade não oferecida.
CREATE TABLE games (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  company_id   INT UNSIGNED  NOT NULL,
  owner_id     INT UNSIGNED  NOT NULL,                 -- quem anunciou
  rawg_id      INT           NOT NULL,
  name         VARCHAR(200)  NOT NULL,
  released_at  DATE          NULL,
  cover_url    VARCHAR(500)  NULL,                     -- capa do RAWG ou a enviada pelo dono
  description  TEXT          NULL,                     -- descrição do RAWG (em inglês), até 5000 caracteres
  rental_price DECIMAL(10,2) NULL,                     -- mensalidade; vazio = não aluga
  sale_price   DECIMAL(10,2) NULL,                     -- vitalício; vazio = não vende
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at   DATETIME      NULL,                     -- anúncio retirado
  CONSTRAINT pk_games PRIMARY KEY (id),
  -- O mesmo dono não anuncia o mesmo jogo duas vezes na mesma empresa.
  CONSTRAINT uq_games_owner_rawg UNIQUE (company_id, owner_id, rawg_id),
  -- Alvo das FKs compostas de loans e purchases ("jogo desta empresa").
  CONSTRAINT uq_games_company_id UNIQUE (company_id, id),
  CONSTRAINT chk_games_name CHECK (name <> ''),
  CONSTRAINT chk_games_rental CHECK (rental_price > 0),
  CONSTRAINT chk_games_sale CHECK (sale_price > 0),
  CONSTRAINT chk_games_oferta CHECK (rental_price IS NOT NULL OR sale_price IS NOT NULL),
  CONSTRAINT chk_games_venda_maior CHECK (
    rental_price IS NULL OR sale_price IS NULL OR sale_price > rental_price
  ),
  CONSTRAINT fk_games_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE RESTRICT,
  CONSTRAINT fk_games_owner FOREIGN KEY (company_id, owner_id)
    REFERENCES company_users (company_id, user_id) ON DELETE RESTRICT  -- dono é membro da empresa
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 4. TABELAS QUE DEPENDEM DE games
-- ---------------------------------------------------------------------------

-- Ligação N:N entre jogos e gêneros. Não precisa de company_id: o jogo já
-- tem, e os gêneros são de todas as empresas.
CREATE TABLE game_genres (
  game_id  INT UNSIGNED NOT NULL,
  genre_id INT UNSIGNED NOT NULL,
  CONSTRAINT pk_game_genres PRIMARY KEY (game_id, genre_id),
  CONSTRAINT fk_gg_game FOREIGN KEY (game_id)
    REFERENCES games (id) ON DELETE CASCADE,          -- a ligação não vale nada sem o jogo
  CONSTRAINT fk_gg_genre FOREIGN KEY (genre_id)
    REFERENCES genres (id) ON DELETE RESTRICT         -- não exclui gênero em uso (ver rotas)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Um registro por inscrição de aluguel (assinatura mensal, ADR 0005).
-- Os meses pagos ficam em loan_payments. Aluguel é histórico: não tem deleted_at.
CREATE TABLE loans (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  company_id   INT UNSIGNED  NOT NULL,
  user_id      INT UNSIGNED  NOT NULL,                 -- quem alugou
  game_id      INT UNSIGNED  NOT NULL,
  loaned_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- inscrição
  returned_at  DATETIME      NULL,                     -- devolvido, cancelado ou virou compra
  rental_price DECIMAL(10,2) NOT NULL,                 -- mensalidade do dia da inscrição
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- 1 enquanto o aluguel está aberto, NULL depois de encerrado. O UNIQUE abaixo
  -- aceita vários NULL, então só barra um segundo aluguel aberto do mesmo jogo
  -- para o mesmo usuário. É o jeito do MySQL, que não tem índice parcial.
  open_flag    TINYINT       AS (IF(returned_at IS NULL, 1, NULL)) STORED,
  CONSTRAINT pk_loans PRIMARY KEY (id),
  CONSTRAINT uq_loans_um_aberto UNIQUE (user_id, game_id, open_flag),
  -- Alvo das FKs compostas de loan_payments e purchases.
  CONSTRAINT uq_loans_company_id UNIQUE (company_id, id),
  CONSTRAINT chk_loans_price CHECK (rental_price > 0),
  CONSTRAINT chk_loans_devolucao CHECK (returned_at IS NULL OR returned_at >= loaned_at),
  CONSTRAINT fk_loans_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE RESTRICT,
  CONSTRAINT fk_loans_user FOREIGN KEY (company_id, user_id)
    REFERENCES company_users (company_id, user_id) ON DELETE RESTRICT,  -- membro da empresa
  CONSTRAINT fk_loans_game FOREIGN KEY (company_id, game_id)
    REFERENCES games (company_id, id) ON DELETE RESTRICT                -- jogo da mesma empresa
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 5. TABELAS QUE DEPENDEM DE loans
-- ---------------------------------------------------------------------------

-- Um registro por mês pago do aluguel. O dono do jogo ou um admin da empresa registra.
-- O 1º mês começa quando é pago; cada mês seguinte começa no fim do anterior.
CREATE TABLE loan_payments (
  id            INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  company_id    INT UNSIGNED      NOT NULL,
  loan_id       INT UNSIGNED      NOT NULL,
  period_number SMALLINT UNSIGNED NOT NULL,            -- 1º mês, 2º mês...
  period_start  DATETIME          NOT NULL,
  -- Cada mês vale 30 dias, calculado pelo banco.
  period_end    DATETIME          AS (period_start + INTERVAL 30 DAY) STORED,
  amount        DECIMAL(10,2)     NOT NULL,            -- valor pago no mês
  paid_at       DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  marked_by     INT UNSIGNED      NOT NULL,            -- dono do jogo ou admin
  created_at    DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_loan_payments PRIMARY KEY (id),
  CONSTRAINT uq_loan_payments_mes UNIQUE (loan_id, period_number),
  CONSTRAINT chk_loan_payments_mes CHECK (period_number >= 1),
  CONSTRAINT chk_loan_payments_valor CHECK (amount > 0),
  CONSTRAINT fk_lp_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE RESTRICT,
  CONSTRAINT fk_lp_loan FOREIGN KEY (company_id, loan_id)
    REFERENCES loans (company_id, id) ON DELETE RESTRICT,               -- histórico não pode sumir
  CONSTRAINT fk_lp_marked_by FOREIGN KEY (company_id, marked_by)
    REFERENCES company_users (company_id, user_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Um registro por compra. Compra é vitalícia e não muda.
CREATE TABLE purchases (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  company_id   INT UNSIGNED  NOT NULL,
  user_id      INT UNSIGNED  NOT NULL,                 -- quem comprou
  game_id      INT UNSIGNED  NOT NULL,
  loan_id      INT UNSIGNED  NULL,                     -- aluguel que a compra encerrou
  purchased_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sale_price   DECIMAL(10,2) NOT NULL,                 -- valor do dia da compra
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_purchases PRIMARY KEY (id),
  CONSTRAINT uq_purchases_user_game UNIQUE (user_id, game_id),   -- compra uma vez só
  CONSTRAINT uq_purchases_loan UNIQUE (loan_id),
  CONSTRAINT chk_purchases_price CHECK (sale_price > 0),
  CONSTRAINT fk_purchases_company FOREIGN KEY (company_id)
    REFERENCES companies (id) ON DELETE RESTRICT,
  CONSTRAINT fk_purchases_user FOREIGN KEY (company_id, user_id)
    REFERENCES company_users (company_id, user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_purchases_game FOREIGN KEY (company_id, game_id)
    REFERENCES games (company_id, id) ON DELETE RESTRICT,
  -- Com loan_id vazio (compra direta), o MySQL não confere esta FK.
  CONSTRAINT fk_purchases_loan FOREIGN KEY (company_id, loan_id)
    REFERENCES loans (company_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 6. STATUS CALCULADO DOS ALUGUÉIS (view, nada é gravado)
-- ---------------------------------------------------------------------------

-- Regra do ADR 0005:
--   returned        -> returned_at preenchido (devolvido, cancelado ou virou compra)
--   pending_payment -> nenhum mês pago
--   active          -> ainda não chegou o prazo (vencimento - 3 dias)
--   payment_overdue -> chegou o prazo sem pagar o mês seguinte nem devolver
-- Usuário suspenso numa empresa = tem algum aluguel payment_overdue nela (ADR 0009).
CREATE VIEW loans_status AS
SELECT
  l.id          AS loan_id,
  l.company_id,
  l.user_id,
  l.game_id,
  l.loaned_at,
  l.returned_at,
  l.rental_price,
  p.months_paid,
  p.paid_until,                                        -- vencimento do último mês pago
  p.paid_until - INTERVAL 3 DAY AS renewal_deadline,   -- prazo para pagar ou devolver
  CASE
    WHEN l.returned_at IS NOT NULL                 THEN 'returned'
    WHEN p.paid_until IS NULL                      THEN 'pending_payment'
    WHEN NOW() < p.paid_until - INTERVAL 3 DAY     THEN 'active'
    ELSE 'payment_overdue'
  END AS status
FROM loans AS l
LEFT JOIN (
  SELECT loan_id, COUNT(*) AS months_paid, MAX(period_end) AS paid_until
  FROM loan_payments
  GROUP BY loan_id
) AS p ON p.loan_id = l.id;

-- ---------------------------------------------------------------------------
-- PARA RECRIAR DO ZERO (apaga tudo, use só em desenvolvimento)
-- ---------------------------------------------------------------------------
-- DROP VIEW IF EXISTS loans_status;
-- DROP TABLE IF EXISTS purchases, loan_payments, loans, game_genres, games, sessions,
--   company_users, genres, users, companies;
