# database/ (Week 06)

PostgreSQL 16 implementation of the Week 04 ER diagram (18 tables).

| File | Purpose |
|---|---|
| `schema.sql` | Creates all tables, keys, constraints, indexes, trigger, view and helper function |
| `seed.sql` | Free and Pro plans, demo users, sample study data (safe to run again) |
| `reset.sql` | Drops everything (development only) |
| `pgvector.sql` | Enables `vector` and adds the embedding column and index (needed from Week 08) |
| `rls-policies.sql` | Optional row-level security for non-owner database roles (tested) |

## Setup
```bash
export DATABASE_URL=postgresql://user:password@localhost:5432/edunexa
psql "$DATABASE_URL" -f database/schema.sql
psql "$DATABASE_URL" -f database/seed.sql     # optional
```
Start again from zero: `psql "$DATABASE_URL" -f database/reset.sql` then run the two commands above.
On Supabase, paste the files into the SQL editor in the same order.

## Tables
`plans`, `users`, `subscriptions`, `payments`, `usage_counters`, `activity_logs`, `ai_request_logs`, `documents`, `document_chunks`, `flashcard_sets`, `flashcards`, `quizzes`, `quiz_questions`, `quiz_attempts`, `notes`, `chat_sessions`, `chat_messages`, `projects`.

## Main rules enforced by the database
- Every table has a UUID primary key and foreign keys for all relationships.
- Email is unique ignoring case; an email account must have a password hash.
- A user can have only one active subscription (partial unique index).
- A quiz question has exactly 4 options; a quiz score cannot exceed the number of questions.
- Deleting a user deletes all of their data. Deleting a document keeps flashcard sets, quizzes, notes and chats (the link is set to NULL) and removes its chunks.
- `updated_at` is maintained by a trigger. `app_today()` gives the current date in Asia/Dhaka for daily limits.
- View `v_user_current_plan` shows each user's current plan; an expired Pro plan falls back to Free.

## Differences from the Week 04 ER diagram
- Added `users.password_hash`, `token_version`, `reset_token_hash`, `reset_token_expires_at`, `last_login_at` for our own authentication (Week 05 planned Supabase Auth).
- Added `ai_request_logs`, `usage_counters` and `activity_logs` columns needed by the usage limiter and admin reports.
- Added `updated_at` columns and the plan-fallback view.
- Prisma is not used for the Week 06 backend; `prisma/schema.prisma` is kept only as the original draft.
