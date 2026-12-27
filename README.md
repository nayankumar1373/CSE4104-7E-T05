# EduNexa AI

EduNexa AI is a full-stack study workspace for university students. Students upload their own materials (PDF, DOCX, PPTX, web pages and YouTube lectures) and use them to create flashcards, notes and quizzes, or to ask questions and get answers with source citations.

- Course: CSE4104
- Team: CSE4104-7E-T05 (Section 7E)
- Department: Computer Science and Engineering, Northern University of Business and Technology, Khulna
- Course Instructor: Md. Riaz Mahmud, Assistant Professor

## Features

### Student Workspace

- **Documents:** Upload files, web pages or YouTube URLs. Content is processed in the background with a progress bar and can then be used in every study tool.
- **Flashcards:** Generate sets from documents, pasted text or topics, with adjustable card count and difficulty. Cards can be marked as new, known or for review.
- **Quizzes:** Multiple-choice quizzes with instant grading, explanations and attempt history. Answer keys stay hidden during an attempt.
- **Notes:** Create concise or detailed notes, edit them in place and export them as Markdown.
- **Chat with PDF:** Ask questions across multiple PDFs. Answers include clickable page citations and a built-in source viewer.
- **Chat with YouTube:** Watch the video alongside the chat, get timestamped answers and summaries, and generate study material from it.
- **Dashboard:** Study streak, weekly goals, activity breakdown, calendar heatmap and recent activity.
- **Account and Billing:** Email and password sign-in, password reset, profile settings, light and dark themes, daily AI quota, and Pro upgrades through mobile banking with receipt history.

### Admin Console

The admin console is available at `/admin` and has its own login. Additional admins are added directly in the database.

- **Overview:** Student counts by plan, daily AI requests, errors from the last 24 hours, sign-up trends and usage by feature.
- **Users:** Search and filter students, view 7-day AI usage, change plans (Free, Pro or Tester) and suspend or reactivate accounts.
- **Plans and Payments:** Edit plan limits and pricing, manage receiver numbers, and approve or reject transaction ID (TrxID) submissions. Approval activates Pro for 30 days.
- **Reports:** Usage, user growth and payment reports with JSON preview and CSV export.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16.5 (App Router), React 19, TypeScript, Mantine UI 9, Tabler Icons, Recharts, Lottie |
| Backend | Node.js 22 (custom HTTP router, no framework), pg, zod, pdf-parse, native DOCX/PPTX and YouTube extractors, scrypt, JWT |
| Database | PostgreSQL (Neon), full-text search with GIN indexes, pgvector-ready |
| AI | OpenRouter API with automatic model fallback |
| Payments | Manual mobile banking verification (bKash, Nagad, Rocket, Upay) |

## Architecture

```text
Study materials (PDF, DOCX, PPTX, web, YouTube)
                      |
        Content extraction and chunking
                      |
           Shared Knowledge Layer
                      |
   Flashcards, Quizzes, Notes, PDF and YouTube Chat
```

Each document is processed once and stored in the Shared Knowledge Layer, so features do not send the full document to the model again. The layer uses a PostgreSQL cache, a single-flight lock, token budgeting and citation validation.

Student and admin routes are protected by JWT verification, token revocation and role-based access control.

## Getting Started

### Prerequisites

- Node.js 22 or later, with npm
- PostgreSQL 15 or later, local or hosted on [Neon](https://neon.tech)
- An [OpenRouter](https://openrouter.ai) API key

### Backend

```bash
cd backend
npm install
cp .env.example .env
```

Set the following variables in `backend/.env`:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `DATABASE_SSL` | Set to `true` for Neon or other hosted databases |
| `JWT_SECRET` | Random string, at least 32 characters |
| `PAYMENT_WEBHOOK_SECRET` | Random string, at least 8 characters |
| `OPENROUTER_API_KEY` | Your OpenRouter key |

Then set up the database and start the server:

```bash
npm run db:schema
npm run db:seed
npm run dev
```

The API runs at `http://localhost:4000`. The health check is at `/api/health`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

The app runs at `http://localhost:3000`. If the backend uses a different host or port, set `NEXT_PUBLIC_API_URL` in `frontend/.env.local`.

### Testing

Run each command from the repository root.

```bash
# Backend unit tests (offline)
(cd backend && node --test tests/units.test.js tests/ai-architecture.units.test.js)

# Backend integration tests (needs backend/.env.test with a test database)
(cd backend && npm test)

# Frontend type check and lint
(cd frontend && npx tsc --noEmit && npm run lint)
```

## Repository Structure

```text
.
├── frontend/         Next.js web app (student and admin)
├── backend/          REST API, AI pipeline, extractors and tests
├── database/         Schema, seed, reset, pgvector and RLS scripts
├── postman/          API collection and environment
├── design/           HTML prototype, screens, flows and design system
├── documentation/    Design documents and progress reports
├── docs/             Proposal, SRS, diagrams, API and setup guides
├── prisma/           Prisma schema reference
├── .env.example      Example environment variables
└── CONTRIBUTING.md   Branch, commit and pull request rules
```

## Documentation

| Document | File |
|----------|------|
| Project Proposal | [docs/CSE4104-7E-T05_Proposal.pdf](docs/CSE4104-7E-T05_Proposal.pdf) |
| Team Information Sheet | [docs/CSE4104-7E-T05_TeamInfo.pdf](docs/CSE4104-7E-T05_TeamInfo.pdf) |
| Software Requirements Specification (SRS) | [docs/srs/CSE4104-7E-T05_SRS.pdf](docs/srs/CSE4104-7E-T05_SRS.pdf) |
| System Design Document | [documentation/CSE4104-7E-T05_SystemDesign.pdf](documentation/CSE4104-7E-T05_SystemDesign.pdf) |
| AI Integration Workflow | [documentation/CSE4104-7E-T05_AIWorkflow.pdf](documentation/CSE4104-7E-T05_AIWorkflow.pdf) |
| UI/UX Design Document | [documentation/CSE4104-7E-T05_UIDesign.pdf](documentation/CSE4104-7E-T05_UIDesign.pdf) |
| User Flow | [documentation/CSE4104-7E-T05_UserFlow.pdf](documentation/CSE4104-7E-T05_UserFlow.pdf) |
| Development Plan | [documentation/CSE4104-7E-T05_DevelopmentPlan.pdf](documentation/CSE4104-7E-T05_DevelopmentPlan.pdf) |
| Backend Progress Report | [documentation/CSE4104-7E-T05_BackendProgress.pdf](documentation/CSE4104-7E-T05_BackendProgress.pdf) |
| Database Design | [documentation/CSE4104-7E-T05_DatabaseDesign.pdf](documentation/CSE4104-7E-T05_DatabaseDesign.pdf) |
| Architecture Notes | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| API Reference | [docs/API.md](docs/API.md) |
| Setup Guide | [docs/SETUP.md](docs/SETUP.md) |
| Project Plan & Roadmap | [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md) |
| Postman Collection | [postman/CSE4104-7E-T05_APICollection.json](postman/CSE4104-7E-T05_APICollection.json) |
| Contribution Rules | [CONTRIBUTING.md](CONTRIBUTING.md) |

### Diagrams

| Diagram | File |
|---------|------|
| Updated Use Case Diagram | [CSE4104-7E-T05_UseCaseDiagram.pdf](docs/diagrams/CSE4104-7E-T05_UseCaseDiagram.pdf) |
| ER Diagram | [CSE4104-7E-T05_ERDiagram.pdf](docs/diagrams/CSE4104-7E-T05_ERDiagram.pdf) |
| System Architecture Diagram | [CSE4104-7E-T05_SystemArchitectureDiagram.pdf](docs/diagrams/CSE4104-7E-T05_SystemArchitectureDiagram.pdf) |
| Architecture Diagram (Week 03) | [CSE4104-7E-T05_ArchitectureDiagram.pdf](docs/diagrams/CSE4104-7E-T05_ArchitectureDiagram.pdf) |
| Activity Diagrams (All Four) | [CSE4104-7E-T05_ActivityDiagram.pdf](docs/diagrams/CSE4104-7E-T05_ActivityDiagram.pdf) |
| Activity: User Registration | [CSE4104-7E-T05_User Registration Process.pdf](docs/diagrams/CSE4104-7E-T05_User%20Registration%20Process.pdf) |
| Activity: Login Process | [CSE4104-7E-T05_Login Process.pdf](docs/diagrams/CSE4104-7E-T05_Login%20Process.pdf) |
| Activity: Chat with PDF (RAG) | [CSE4104-7E-T05_Chat with PDF (RAG) Workflow.pdf](docs/diagrams/CSE4104-7E-T05_Chat%20with%20PDF%20%28RAG%29%20Workflow.pdf) |
| Activity: AI Flashcard Generation | [CSE4104-7E-T05_AI Flashcard Generation Workflow.pdf](docs/diagrams/CSE4104-7E-T05_AI%20Flashcard%20Generation%20Workflow.pdf) |

## Project Status

Completed:

- Project proposal and SRS
- System design, architecture and UI/UX design
- Backend REST API and database schema
- Student workspace and admin console
- Shared AI architecture and document extraction pipeline
- Account security, admin isolation and payments

Remaining:

- Final production deployment

## Team

| Name | Student ID | Role |
|---|---|---|
| Nayan Kumar Mayra | 11230321373 | Team Leader |
| Ishani Roy Chowdhury | 11230321334 | Member |
| Mohua Kabir Mumu | 11230321246 | Member |

Contact: nayanmayra7878@gmail.com
