-- =====================================================================
-- EduNexa AI : database schema (PostgreSQL 15+, tested on 16)
-- Team CSE4104-7E-T05 | Week 06 | Based on the Week 04 ER diagram
-- 18 tables, primary keys, foreign keys, CHECK constraints, indexes.
--
-- Run:  psql "$DATABASE_URL" -f database/schema.sql
-- Safe to run on an empty database. To start again: database/reset.sql
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 0. Helper function: keep updated_at current
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Today's date in the students' time zone (Bangladesh). Daily usage limits and
-- study streaks reset at local midnight. Change the zone here if needed.
CREATE OR REPLACE FUNCTION app_today() RETURNS date AS $$
  SELECT (now() AT TIME ZONE 'Asia/Dhaka')::date;
$$ LANGUAGE sql STABLE;

-- ---------------------------------------------------------------------
-- 1. PLAN : service tiers (Free / Pro)
-- ---------------------------------------------------------------------
CREATE TABLE plans (
  plan_id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           VARCHAR(20)   NOT NULL UNIQUE,
  daily_ai_limit INTEGER       NOT NULL CHECK (daily_ai_limit >= 0),
  max_file_mb    INTEGER       NOT NULL CHECK (max_file_mb > 0),
  price_bdt      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price_bdt >= 0),
  is_active      BOOLEAN       NOT NULL DEFAULT TRUE
);

-- ---------------------------------------------------------------------
-- 2. USERS : accounts (table is called "users" because USER is reserved)
--    Extra columns for our own authentication (see database/README.md):
--    password_hash, token_version, reset_token_hash, reset_token_expires_at,
--    last_login_at, updated_at.
-- ---------------------------------------------------------------------
CREATE TABLE users (
  user_id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  email                  VARCHAR(255)  NOT NULL,
  full_name              VARCHAR(120)  NOT NULL CHECK (length(btrim(full_name)) >= 2),
  avatar_url             TEXT,
  auth_provider          VARCHAR(20)   NOT NULL DEFAULT 'email'
                           CHECK (auth_provider IN ('email', 'google')),
  role                   VARCHAR(10)   NOT NULL DEFAULT 'student'
                           CHECK (role IN ('student', 'admin')),
  status                 VARCHAR(10)   NOT NULL DEFAULT 'active'
                           CHECK (status IN ('active', 'suspended')),
  theme_pref             VARCHAR(10)   NOT NULL DEFAULT 'light'
                           CHECK (theme_pref IN ('light', 'dark')),
  weekly_goal            INTEGER       NOT NULL DEFAULT 10
                           CHECK (weekly_goal BETWEEN 1 AND 200),
  password_hash          TEXT,
  token_version          INTEGER       NOT NULL DEFAULT 0,
  reset_token_hash       TEXT,
  reset_token_expires_at TIMESTAMPTZ,
  last_login_at          TIMESTAMPTZ,
  created_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT users_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  -- an e-mail account must have a password; a Google account must not need one
  CONSTRAINT users_password_required CHECK (auth_provider <> 'email' OR password_hash IS NOT NULL)
);
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));
CREATE INDEX users_role_status_idx ON users (role, status);
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 3. SUBSCRIPTION : which plan a user has and for how long
-- ---------------------------------------------------------------------
CREATE TABLE subscriptions (
  subscription_id UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  plan_id         INTEGER     NOT NULL REFERENCES plans(plan_id) ON DELETE RESTRICT,
  status          VARCHAR(10) NOT NULL DEFAULT 'active'
                    CHECK (status IN ('pending', 'active', 'expired', 'cancelled')),
  start_date      DATE        NOT NULL DEFAULT app_today(),
  end_date        DATE,
  CONSTRAINT subscriptions_dates CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX subscriptions_user_idx ON subscriptions (user_id);
CREATE INDEX subscriptions_plan_idx ON subscriptions (plan_id);
-- a user can have only one active subscription at a time
CREATE UNIQUE INDEX subscriptions_one_active_uq ON subscriptions (user_id) WHERE status = 'active';

-- ---------------------------------------------------------------------
-- 4. PAYMENT : sandbox payment records
-- ---------------------------------------------------------------------
CREATE TABLE payments (
  payment_id      UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID          NOT NULL REFERENCES subscriptions(subscription_id) ON DELETE CASCADE,
  amount          NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
  currency        VARCHAR(3)    NOT NULL DEFAULT 'BDT',
  gateway         VARCHAR(20)   NOT NULL CHECK (gateway IN ('SSLCommerz', 'bKash')),
  transaction_ref VARCHAR(100)  NOT NULL UNIQUE,
  status          VARCHAR(10)   NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'success', 'failed')),
  paid_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT payments_paid_at CHECK (status <> 'success' OR paid_at IS NOT NULL)
);
CREATE INDEX payments_subscription_idx ON payments (subscription_id);
CREATE INDEX payments_status_created_idx ON payments (status, created_at);

-- ---------------------------------------------------------------------
-- 5. USAGE_COUNTER : AI requests per user, feature and day
-- ---------------------------------------------------------------------
CREATE TABLE usage_counters (
  usage_id      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  feature       VARCHAR(30) NOT NULL
                  CHECK (feature IN ('flashcard', 'quiz', 'notes', 'chat_pdf', 'chat_youtube',
                                     'tutor', 'instant_answer', 'project')),
  usage_date    DATE        NOT NULL DEFAULT app_today(),
  request_count INTEGER     NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  CONSTRAINT usage_counters_unique UNIQUE (user_id, feature, usage_date)
);

-- ---------------------------------------------------------------------
-- 6. ACTIVITY_LOG : events used for progress, streak and admin statistics
-- ---------------------------------------------------------------------
CREATE TABLE activity_logs (
  activity_id   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  activity_type VARCHAR(30) NOT NULL
                  CHECK (activity_type IN ('register', 'login', 'document_added', 'flashcard_set_created',
                                           'flashcard_reviewed', 'quiz_created', 'quiz_completed',
                                           'note_saved', 'chat_started', 'project_created',
                                           'plan_upgraded')),
  ref_id        UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activity_logs_user_created_idx ON activity_logs (user_id, created_at DESC);
CREATE INDEX activity_logs_type_created_idx ON activity_logs (activity_type, created_at);

-- ---------------------------------------------------------------------
-- 7. AI_REQUEST_LOG : every AI call (used from Week 08)
-- ---------------------------------------------------------------------
CREATE TABLE ai_request_logs (
  log_id      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  feature     VARCHAR(30) NOT NULL,
  provider    VARCHAR(20) NOT NULL CHECK (provider IN ('openai', 'gemini')),
  model       VARCHAR(50),
  tokens_used INTEGER     CHECK (tokens_used IS NULL OR tokens_used >= 0),
  latency_ms  INTEGER     CHECK (latency_ms IS NULL OR latency_ms >= 0),
  status      VARCHAR(10) NOT NULL CHECK (status IN ('success', 'error')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ai_request_logs_user_idx ON ai_request_logs (user_id, created_at DESC);
CREATE INDEX ai_request_logs_status_idx ON ai_request_logs (status, created_at);

-- ---------------------------------------------------------------------
-- 8. DOCUMENT : uploaded PDFs, images, YouTube and web sources
-- ---------------------------------------------------------------------
CREATE TABLE documents (
  document_id  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID         NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  title        VARCHAR(200) NOT NULL CHECK (length(btrim(title)) >= 1),
  source_type  VARCHAR(10)  NOT NULL CHECK (source_type IN ('pdf', 'youtube', 'web', 'image')),
  storage_url  TEXT,
  source_url   TEXT,
  file_size_kb INTEGER      CHECK (file_size_kb IS NULL OR file_size_kb >= 0),
  status       VARCHAR(12)  NOT NULL DEFAULT 'processing'
                 CHECK (status IN ('processing', 'ready', 'failed')),
  uploaded_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- a link source needs a URL; a file source needs a storage path
  CONSTRAINT documents_source_present CHECK (
    (source_type IN ('youtube', 'web') AND source_url IS NOT NULL) OR
    (source_type IN ('pdf', 'image')   AND storage_url IS NOT NULL)
  )
);
CREATE INDEX documents_user_uploaded_idx ON documents (user_id, uploaded_at DESC);
CREATE INDEX documents_user_type_idx ON documents (user_id, source_type);

-- ---------------------------------------------------------------------
-- 9. DOCUMENT_CHUNK : text pieces of a document (RAG)
--    The embedding column VECTOR(1536) is added at the end of this file
--    when the pgvector extension is available (Supabase has it).
-- ---------------------------------------------------------------------
CREATE TABLE document_chunks (
  chunk_id    UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID    NOT NULL REFERENCES documents(document_id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  content     TEXT    NOT NULL,
  page_number INTEGER CHECK (page_number IS NULL OR page_number >= 1),
  CONSTRAINT document_chunks_unique UNIQUE (document_id, chunk_index)
);

-- ---------------------------------------------------------------------
-- 10-11. FLASHCARD_SET and FLASHCARD
-- ---------------------------------------------------------------------
CREATE TABLE flashcard_sets (
  set_id      UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  document_id UUID         REFERENCES documents(document_id) ON DELETE SET NULL,
  title       VARCHAR(200) NOT NULL CHECK (length(btrim(title)) >= 1),
  source_type VARCHAR(10)  NOT NULL DEFAULT 'text' CHECK (source_type IN ('text', 'pdf', 'topic')),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX flashcard_sets_user_idx ON flashcard_sets (user_id, created_at DESC);
CREATE INDEX flashcard_sets_document_idx ON flashcard_sets (document_id);

CREATE TABLE flashcards (
  card_id  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id   UUID        NOT NULL REFERENCES flashcard_sets(set_id) ON DELETE CASCADE,
  question TEXT        NOT NULL CHECK (length(btrim(question)) >= 1),
  answer   TEXT        NOT NULL CHECK (length(btrim(answer)) >= 1),
  status   VARCHAR(10) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'known', 'review')),
  position INTEGER     NOT NULL DEFAULT 0 CHECK (position >= 0)
);
CREATE INDEX flashcards_set_position_idx ON flashcards (set_id, position);

-- ---------------------------------------------------------------------
-- 12-14. QUIZ, QUIZ_QUESTION, QUIZ_ATTEMPT
-- ---------------------------------------------------------------------
CREATE TABLE quizzes (
  quiz_id        UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID         NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  document_id    UUID         REFERENCES documents(document_id) ON DELETE SET NULL,
  title          VARCHAR(200) NOT NULL CHECK (length(btrim(title)) >= 1),
  difficulty     VARCHAR(10)  NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question_count INTEGER      NOT NULL DEFAULT 0 CHECK (question_count >= 0),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX quizzes_user_idx ON quizzes (user_id, created_at DESC);
CREATE INDEX quizzes_document_idx ON quizzes (document_id);

CREATE TABLE quiz_questions (
  question_id    UUID     PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id        UUID     NOT NULL REFERENCES quizzes(quiz_id) ON DELETE CASCADE,
  question_text  TEXT     NOT NULL CHECK (length(btrim(question_text)) >= 1),
  options        JSONB    NOT NULL,
  correct_option SMALLINT NOT NULL CHECK (correct_option BETWEEN 0 AND 3),
  explanation    TEXT,
  position       INTEGER  NOT NULL DEFAULT 0,
  -- exactly four options
  CONSTRAINT quiz_questions_four_options CHECK (
    jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4
  )
);
CREATE INDEX quiz_questions_quiz_idx ON quiz_questions (quiz_id, position);

CREATE TABLE quiz_attempts (
  attempt_id      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id         UUID        NOT NULL REFERENCES quizzes(quiz_id) ON DELETE CASCADE,
  user_id         UUID        NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  score           INTEGER     NOT NULL CHECK (score >= 0),
  total_questions INTEGER     NOT NULL CHECK (total_questions > 0),
  attempted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT quiz_attempts_score_range CHECK (score <= total_questions)
);
CREATE INDEX quiz_attempts_quiz_idx ON quiz_attempts (quiz_id, attempted_at DESC);
CREATE INDEX quiz_attempts_user_idx ON quiz_attempts (user_id, attempted_at DESC);

-- ---------------------------------------------------------------------
-- 15. NOTE
-- ---------------------------------------------------------------------
CREATE TABLE notes (
  note_id     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  document_id UUID         REFERENCES documents(document_id) ON DELETE SET NULL,
  title       VARCHAR(200) NOT NULL CHECK (length(btrim(title)) >= 1),
  content     TEXT         NOT NULL DEFAULT '',
  source_type VARCHAR(10)  CHECK (source_type IS NULL OR source_type IN ('pdf', 'web', 'image')),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX notes_user_idx ON notes (user_id, created_at DESC);
CREATE INDEX notes_document_idx ON notes (document_id);

-- ---------------------------------------------------------------------
-- 16-17. CHAT_SESSION and CHAT_MESSAGE
-- ---------------------------------------------------------------------
CREATE TABLE chat_sessions (
  session_id  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  document_id UUID         REFERENCES documents(document_id) ON DELETE SET NULL,
  mode        VARCHAR(10)  NOT NULL CHECK (mode IN ('pdf', 'youtube', 'tutor', 'instant')),
  title       VARCHAR(200) NOT NULL DEFAULT 'New chat',
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX chat_sessions_user_idx ON chat_sessions (user_id, created_at DESC);
CREATE INDEX chat_sessions_document_idx ON chat_sessions (document_id);

CREATE TABLE chat_messages (
  message_id  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  UUID        NOT NULL REFERENCES chat_sessions(session_id) ON DELETE CASCADE,
  sender      VARCHAR(10) NOT NULL CHECK (sender IN ('user', 'assistant')),
  content     TEXT        NOT NULL CHECK (length(btrim(content)) >= 1),
  source_refs JSONB       NOT NULL DEFAULT '[]'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_session_idx ON chat_messages (session_id, created_at);

-- ---------------------------------------------------------------------
-- 18. PROJECT : Project Assistant data
-- ---------------------------------------------------------------------
CREATE TABLE projects (
  project_id   UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID         NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  title        VARCHAR(200) NOT NULL CHECK (length(btrim(title)) >= 1),
  course_name  VARCHAR(120),
  ideas        JSONB        NOT NULL DEFAULT '[]'::jsonb,
  outline      JSONB,
  report_draft TEXT,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX projects_user_idx ON projects (user_id, created_at DESC);

-- ---------------------------------------------------------------------
-- View: the plan that is valid for each user right now.
-- Active subscription whose end_date has not passed; otherwise Free.
-- ---------------------------------------------------------------------
CREATE VIEW v_user_current_plan AS
SELECT u.user_id,
       p.plan_id,
       p.name           AS plan_name,
       p.daily_ai_limit,
       p.max_file_mb,
       s.subscription_id,
       s.start_date,
       s.end_date
FROM users u
LEFT JOIN subscriptions s
       ON s.user_id = u.user_id
      AND s.status = 'active'
      AND (s.end_date IS NULL OR s.end_date >= app_today())
JOIN plans p
       ON p.plan_id = COALESCE(s.plan_id, (SELECT plan_id FROM plans WHERE name = 'Free'));

-- ---------------------------------------------------------------------
-- Optional: embedding column (pgvector). Skipped with a notice when the
-- extension is not installed, so the schema still loads on plain PostgreSQL.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS vector;
    ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding vector(1536);
    CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
      ON document_chunks USING hnsw (embedding vector_cosine_ops);
    RAISE NOTICE 'pgvector enabled: document_chunks.embedding created';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pgvector not available (%): embedding column skipped. Enable it on Supabase before Week 08.', SQLERRM;
  END;
END $$;

COMMIT;
