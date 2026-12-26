-- =====================================================================
-- Optional defence in depth: row-level security (NFR-08)
-- Each database session can only see rows of the user id it declares:
--     SET app.current_user_id = '<uuid>';
-- The Week 06 API checks ownership in every query (WHERE user_id = ...) and
-- connects as the table owner, which bypasses RLS. These policies protect
-- the data when a different, non-owner database role is used (for example
-- the Supabase "authenticated" role or direct SQL access).
-- Run after schema.sql:  psql "$DATABASE_URL" -f database/rls-policies.sql
-- =====================================================================
BEGIN;

CREATE OR REPLACE FUNCTION app_current_user() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['documents', 'flashcard_sets', 'quizzes', 'quiz_attempts', 'notes',
                           'chat_sessions', 'projects', 'activity_logs', 'usage_counters',
                           'subscriptions', 'ai_request_logs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS own_rows ON %I', t);
    EXECUTE format('CREATE POLICY own_rows ON %I USING (user_id = app_current_user()) WITH CHECK (user_id = app_current_user())', t);
  END LOOP;
END $$;

-- users: a user sees and edits only their own row
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_row ON users;
CREATE POLICY own_row ON users USING (user_id = app_current_user()) WITH CHECK (user_id = app_current_user());

-- tables that belong to a user through a parent table
ALTER TABLE flashcards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON flashcards;
CREATE POLICY own_rows ON flashcards
  USING (EXISTS (SELECT 1 FROM flashcard_sets s WHERE s.set_id = flashcards.set_id AND s.user_id = app_current_user()));

ALTER TABLE quiz_questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON quiz_questions;
CREATE POLICY own_rows ON quiz_questions
  USING (EXISTS (SELECT 1 FROM quizzes q WHERE q.quiz_id = quiz_questions.quiz_id AND q.user_id = app_current_user()));

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON chat_messages;
CREATE POLICY own_rows ON chat_messages
  USING (EXISTS (SELECT 1 FROM chat_sessions c WHERE c.session_id = chat_messages.session_id AND c.user_id = app_current_user()));

ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON document_chunks;
CREATE POLICY own_rows ON document_chunks
  USING (EXISTS (SELECT 1 FROM documents d WHERE d.document_id = document_chunks.document_id AND d.user_id = app_current_user()));

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON payments;
CREATE POLICY own_rows ON payments
  USING (EXISTS (SELECT 1 FROM subscriptions s WHERE s.subscription_id = payments.subscription_id AND s.user_id = app_current_user()));

-- plans are public reference data
COMMIT;
