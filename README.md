# EduNexa AI: Your Intelligent Learning & Project Workspace

| | |
|---|---|
| **Course** | CSE4104 |
| **Team** | CSE4104-7E-T05 |
| **Section** | 7E |
| **Department** | Department of CSE, Northern University of Business and Technology, Khulna |
| **Course Instructor** | Md. Riaz Mahmud, Assistant Professor |

EduNexa AI is an AI-based web platform where university students turn their own study material into flashcards, notes, quizzes and cited answers, and get structured help with their course projects.

## Development Roadmap (Weeks 06 to 11)

| Week | Focus |
|------|-------|
| 06 | Backend and database implementation: PostgreSQL schema, authentication, core APIs, tests (done) |
| 07 | Frontend core, document upload and processing pipeline |
| 08 | AI integration: AI Gateway, RAG, Chat with PDF / YouTube, Flashcards |
| 09 | Feature completion: Quiz, Notes, Tutor, Answers, Projects, Plans, Admin |
| 10 | Testing, debugging, polish |
| 11 | Deployment, final documents, demo |

Task distribution: Nayan (backend, database, AI Gateway, deployment), Ishani (frontend, UI/UX), Mohua (AI prompts, testing, documentation). Details in [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md).

## Team Information

| No. | Name | Student ID | Role |
|-----|------|-----------|------|
| 1 | Nayan Kumar Mayra | 11230321373 | Team Leader |
| 2 | Ishani Roy Chowdhury | 11230321334 | Member |
| 3 | Mohua Kabir Mumu | 11230321246 | Member |

Team Leader Email: nayanmayra7878@gmail.com

## Objectives

- Generate flashcards and quizzes automatically from text, a PDF or a topic name.
- Let students chat with a PDF or a YouTube video and receive answers based on the actual content, with source references.
- Create short, structured notes and step-by-step answers from text or images.
- Provide an AI Tutor for concept explanations and a Project Assistant for project ideas, outlines and report drafting help.
- Show learning progress, study streak and recent activity on a simple dashboard.
- Offer a calm, easy-to-use interface with a soft light theme, optional dark mode and a mobile-friendly layout.
- Provide Free and Pro plans with usage limits, so the service stays affordable.

## Features

- Authentication (email and Google)
- Dashboard (progress ring, study streak, recent activity)
- Flashcard Generator
- Chat with PDF (RAG with page references)
- Chat with YouTube
- Magic Notes
- Quiz Generator
- AI Tutor
- Instant Answers
- Project Assistant
- Progress Tracking
- Plans and Usage Limits (sandbox payment)
- Admin panel (users, monitoring, reports, plan limits)

## Technology Stack

| Layer | Technologies |
|-------|--------------|
| Frontend | Next.js (React), TypeScript, Tailwind CSS, shadcn/ui, Framer Motion, TanStack Query, Zustand, Recharts, next-themes |
| Backend | Node.js 22 REST API (`pg`, `zod`, scrypt, JWT); Week 06 implementation in `backend/` |
| Database | PostgreSQL on Supabase with pgvector |
| Auth and Storage | Own email/password auth with JWT (Week 06); Google sign-in and Supabase Storage planned |
| AI Integration | OpenAI API, Google Gemini API, LangChain, pdf-parse, youtube-transcript |
| Payment (sandbox) | SSLCommerz or bKash sandbox |
| Deployment | Vercel, Sentry, GitHub |

## System Design Summary

- **Architecture:** Frontend (Next.js) -> Backend API (Next.js API routes and service modules) -> Database (PostgreSQL + pgvector), with an AI Gateway to OpenAI / Gemini and external APIs (YouTube transcripts, payment sandbox).
- **Database:** 18 entities including USER, DOCUMENT, DOCUMENT_CHUNK (embeddings), FLASHCARD_SET, QUIZ, NOTE, CHAT_SESSION, PROJECT, PLAN, SUBSCRIPTION and PAYMENT.
- **API:** 66 planned REST endpoints (Auth, User, Dashboard, Documents, Flashcards, Quizzes, Notes, Chat, Projects, Plans and Payments, Admin).
- **AI workflow:** documents are split into chunks and embedded; a question retrieves the most relevant chunks (RAG) and the model answers only from them, with sources shown.

## Documents

| Document | File |
|----------|------|
| Project Proposal | [docs/CSE4104-7E-T05_Proposal.pdf](docs/CSE4104-7E-T05_Proposal.pdf) |
| Team Information Sheet | [docs/CSE4104-7E-T05_TeamInfo.pdf](docs/CSE4104-7E-T05_TeamInfo.pdf) |
| Software Requirements Specification (SRS) | [docs/srs/CSE4104-7E-T05_SRS.pdf](docs/srs/CSE4104-7E-T05_SRS.pdf) |
| System Design Document | [documentation/CSE4104-7E-T05_SystemDesign.pdf](documentation/CSE4104-7E-T05_SystemDesign.pdf) |
| AI Integration Workflow | [documentation/CSE4104-7E-T05_AIWorkflow.pdf](documentation/CSE4104-7E-T05_AIWorkflow.pdf) |
| UI/UX Design Document (Week 05) | [documentation/CSE4104-7E-T05_UIDesign.pdf](documentation/CSE4104-7E-T05_UIDesign.pdf) |
| User Flow (Week 05) | [documentation/CSE4104-7E-T05_UserFlow.pdf](documentation/CSE4104-7E-T05_UserFlow.pdf) |
| Development Plan (Week 05) | [documentation/CSE4104-7E-T05_DevelopmentPlan.pdf](documentation/CSE4104-7E-T05_DevelopmentPlan.pdf) |
| Architecture notes | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Project plan and roadmap | [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md) |
| Backend Progress Report (Week 06) | [documentation/CSE4104-7E-T05_BackendProgress.pdf](documentation/CSE4104-7E-T05_BackendProgress.pdf) |
| Database Design (Week 06) | [documentation/CSE4104-7E-T05_DatabaseDesign.pdf](documentation/CSE4104-7E-T05_DatabaseDesign.pdf) |
| API reference | [docs/API.md](docs/API.md) |
| Postman collection | [postman/CSE4104-7E-T05_APICollection.json](postman/CSE4104-7E-T05_APICollection.json) |
| Setup guide | [docs/SETUP.md](docs/SETUP.md) |
| Contribution rules | [CONTRIBUTING.md](CONTRIBUTING.md) |

## Quick Start (Backend)

```bash
cd backend && npm install
cp .env.example .env          # set DATABASE_URL and JWT_SECRET
npm run db:schema && npm run db:seed
npm start                     # http://localhost:4000/api/health
```

## UI Design (design/)

High-fidelity, clickable prototype: open `design/prototype/index.html` in a browser. Screenshots are in `design/screens/`, user flows and the site map in `design/flows/`, and colours, fonts and components in `design/design-system.md`.

## Diagrams (docs/diagrams)

| Diagram | File |
|---------|------|
| Updated Use Case Diagram | [CSE4104-7E-T05_UseCaseDiagram.pdf](docs/diagrams/CSE4104-7E-T05_UseCaseDiagram.pdf) |
| ER Diagram | [CSE4104-7E-T05_ERDiagram.pdf](docs/diagrams/CSE4104-7E-T05_ERDiagram.pdf) |
| System Architecture Diagram | [CSE4104-7E-T05_SystemArchitectureDiagram.pdf](docs/diagrams/CSE4104-7E-T05_SystemArchitectureDiagram.pdf) |
| Architecture Diagram (Week 03) | [CSE4104-7E-T05_ArchitectureDiagram.pdf](docs/diagrams/CSE4104-7E-T05_ArchitectureDiagram.pdf) |
| Activity Diagrams (all four) | [CSE4104-7E-T05_ActivityDiagram.pdf](docs/diagrams/CSE4104-7E-T05_ActivityDiagram.pdf) |
| Activity: User Registration Process | [CSE4104-7E-T05_User Registration Process.pdf](docs/diagrams/CSE4104-7E-T05_User%20Registration%20Process.pdf) |
| Activity: Login Process | [CSE4104-7E-T05_Login Process.pdf](docs/diagrams/CSE4104-7E-T05_Login%20Process.pdf) |
| Activity: Chat with PDF (RAG) Workflow | [CSE4104-7E-T05_Chat with PDF (RAG) Workflow.pdf](docs/diagrams/CSE4104-7E-T05_Chat%20with%20PDF%20%28RAG%29%20Workflow.pdf) |
| Activity: AI Flashcard Generation Workflow | [CSE4104-7E-T05_AI Flashcard Generation Workflow.pdf](docs/diagrams/CSE4104-7E-T05_AI%20Flashcard%20Generation%20Workflow.pdf) |

## Repository Structure

```
CSE4104-7E-T05/
├── README.md
├── .env.example                 example environment variables (API keys are not stored here)
├── .gitignore
├── CONTRIBUTING.md              branch, commit and pull request rules
├── .github/                     pull request template
├── frontend/                    Next.js pages, components and UI state (added during development)
├── backend/                     Node.js REST API (src, tests, scripts)
├── database/                    schema.sql, seed.sql, reset.sql, pgvector.sql, rls-policies.sql
├── postman/                     API collection and environment
├── design/                      HTML prototype, screens, flow diagrams, design system
├── documentation/               System Design, AI Workflow, UI Design, User Flow, Development Plan, Backend Progress, Database Design
├── docs/
│   ├── CSE4104-7E-T05_Proposal.pdf
│   ├── CSE4104-7E-T05_TeamInfo.pdf
│   ├── ARCHITECTURE.md
│   ├── SETUP.md
│   ├── PROJECT_PLAN.md
│   ├── srs/                     Software Requirements Specification
│   └── diagrams/                use case, ER, architecture and activity diagrams
└── prisma/                      Prisma schema (database design)
```

The backend and database are implemented in Week 06 (see `backend/README.md` and `database/README.md`). The `frontend` folder is added from Week 07.

## Project Status

- [x] Project Proposal
- [x] Software Requirements Specification (SRS) and initial diagrams
- [x] System Design and Software Architecture
- [x] UI/UX Design, User Flow and Development Planning (Week 05)
- [x] Backend and Database Implementation (Week 06)
- [ ] Development (Weeks 07 to 09)
- [ ] Testing and Deployment (Weeks 10 to 11)
