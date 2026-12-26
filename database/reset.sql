-- Removes all EduNexa AI tables. Use only on a development database.
-- psql "$DATABASE_URL" -f database/reset.sql
BEGIN;
DROP VIEW IF EXISTS v_user_current_plan;
DROP TABLE IF EXISTS chat_messages, chat_session_documents, chat_sessions, quiz_attempts, quiz_questions, quizzes,
  flashcards, flashcard_sets, notes, projects, user_concept_mastery, knowledge_concepts, document_knowledge,
  document_chunks, documents, ai_request_logs, activity_logs, usage_counters, payments, subscriptions, users, plans CASCADE;
DROP FUNCTION IF EXISTS app_today();
DROP FUNCTION IF EXISTS set_updated_at();
COMMIT;
