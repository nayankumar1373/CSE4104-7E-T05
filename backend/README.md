# backend/ (Week 06)

Standalone Node.js REST API for EduNexa AI. It uses PostgreSQL directly through the `pg` driver and validates every request with `zod`.

| Item | Choice |
|---|---|
| Runtime | Node.js 22 or later (CommonJS) |
| HTTP layer | small custom router on `node:http` (no Express) |
| Database | PostgreSQL 16 (`database/schema.sql`) |
| Passwords | `scrypt` with a random salt (built into Node) |
| Tokens | HS256 JWT with a `tv` (token version) claim, so logout and password change revoke old tokens |
| Validation | `zod` |
| Tests | `node:test`, run against a real PostgreSQL test database |

## Folder structure
```
backend/
├── package.json
├── .env.example          copy to .env and edit
├── .env.test             settings for the test database (no secrets)
├── scripts/make-seed.js  generates database/seed.sql
├── src/
│   ├── server.js         starts the HTTP server, graceful shutdown
│   ├── app.js            builds the app: modules, health route, error mapping
│   ├── config/env.js     reads and validates environment variables
│   ├── core/             errors, http helpers, router, request validation
│   ├── db/pool.js        PostgreSQL pool, transactions, health ping
│   ├── middleware/       auth (JWT + roles), rate limiter
│   ├── utils/            password hashing, JWT
│   └── modules/          auth, profile, dashboard, documents, flashcards, quizzes,
│                         notes, chat, projects, plans (+payments), admin, ai (stubs)
└── tests/                55 automated tests
```
Layers: `routes` (HTTP and validation) -> `shared services` (usage limits, activity log) -> `db`.

## Run it
```bash
cd backend
npm install
cp .env.example .env            # set DATABASE_URL and a JWT_SECRET of 32+ characters
npm run db:schema               # create the 18 tables
npm run db:seed                 # demo data (optional)
npm start                       # http://localhost:4000/api/health
```
`npm run db:schema` and `db:seed` use the `psql` command, so PostgreSQL client tools must be installed. You can also run the SQL files from any database tool (pgAdmin, Supabase SQL editor).

## Demo accounts (after `npm run db:seed`)
| Role | Email | Password |
|---|---|---|
| Admin | admin@edunexa.test | Admin@12345 |
| Free student | student@edunexa.test | Student@12345 |
| Pro student | pro@edunexa.test | ProStudent@123 |

These are for local development only. Never seed them into a public server.

## Tests
```bash
createdb edunexa_test                      # once, then set DATABASE_URL in .env.test
npm test
```
The test helper refuses to run unless the database name ends with `_test`, because it empties the tables before each test.

## Authentication in short
1. `POST /api/auth/register` stores the user with a scrypt hash and returns a JWT.
2. `POST /api/auth/login` checks the password and returns a JWT (30 attempts per 15 minutes per IP by default).
3. Protected routes need `Authorization: Bearer <token>`. The token is checked for signature, expiry, token version and account status.
4. `requireRole('admin')` protects all `/api/admin/*` routes.
5. Password reset uses a single-use token valid for 30 minutes. Only its SHA-256 hash is stored.

## Error format
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request data", "details": [...], "request_id": "..." } }
```
Common codes: 422 `VALIDATION_ERROR`, 400 `INVALID_ID` / `INVALID_JSON`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN` / `ACCOUNT_SUSPENDED`, 404 `NOT_FOUND`, 409 `CONFLICT`, 413 `PAYLOAD_TOO_LARGE`, 422 database constraint failure, 429 `RATE_LIMITED` / `DAILY_LIMIT_REACHED`, 501 `NOT_IMPLEMENTED`, 503 database unavailable.

## What is not built yet
The AI endpoints (generate flashcards/quizzes/notes, chat with PDF/YouTube, tutor, answers, project assistant) check the daily limit and then return `501 NOT_IMPLEMENTED`. They are implemented in Week 08 with the AI Gateway and RAG. File upload currently registers metadata; real file storage and text extraction come in Week 07.

Full endpoint list: [../docs/API.md](../docs/API.md).
