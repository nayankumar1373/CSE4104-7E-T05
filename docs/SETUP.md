# Project Setup Guide

> Week 06: the backend and database work now (see "Backend setup"). The frontend (steps 4 to 6 below) is added from Week 07.

## Requirements
- Node.js LTS (v22 or later) and npm
- Git
- Accounts: Supabase, OpenAI (API key), Google AI Studio (Gemini key), Vercel (deployment)

## Steps
1. Clone the repository
   ```bash
   git clone https://github.com/nayankumar1373/CSE4104-7E-T05.git
   cd CSE4104-7E-T05
   ```
2. Create your environment file and fill in your own keys (never commit it)
   ```bash
   cp .env.example .env.local
   ```
3. Open the design prototype to see the target screens: `design/prototype/index.html`
4. Install dependencies
   ```bash
   cd frontend && npm install
   ```
5. Prepare the database (Supabase PostgreSQL with pgvector)
   ```bash
   npx prisma generate --schema=../prisma/schema.prisma
   npx prisma migrate dev --schema=../prisma/schema.prisma
   ```
6. Run the app
   ```bash
   npm run dev      # http://localhost:3000
   ```

## Backend setup (Week 06)
Requirements: Node.js 22+, PostgreSQL 16+ with the `psql` tool.
```bash
createdb edunexa
cd backend
npm install
cp .env.example .env     # DATABASE_URL, JWT_SECRET (32+ characters)
npm run db:schema
npm run db:seed          # optional demo data
npm start                # http://localhost:4000/api/health
npm test                 # needs a database named edunexa_test (see .env.test)
```
Then import `postman/` files into Postman to test the API.

## Environment variables
See `.env.example`. Keys are used only on the server (API routes and `backend/` modules).

## Useful scripts (planned)
`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
