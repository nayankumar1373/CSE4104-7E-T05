# EduNexa AI API Reference (Week 06)

Base URL: `http://localhost:4000`. All bodies are JSON. 🔒 means `Authorization: Bearer <token>` is required; 🛡 means the admin role is also required.

## Health
| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Service and database status |

## Authentication
| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/register` | Create account, returns user and token (201) |
| POST | `/api/auth/login` | Log in, returns user and token |
| POST | `/api/auth/logout` 🔒 | Revoke all tokens of the user |
| POST | `/api/auth/forgot-password` | Request a reset token (same reply for unknown emails) |
| POST | `/api/auth/reset-password` | Set a new password with a valid token |
| POST | `/api/auth/change-password` 🔒 | Change password with the current one |
| GET | `/api/auth/google` | Planned (501) |

## Profile and dashboard
| Method | Path | Description |
|---|---|---|
| GET / PUT / DELETE | `/api/profile` 🔒 | View, update, delete account |
| PUT | `/api/profile/theme` 🔒 | light, dark or system |
| PUT | `/api/profile/goal` 🔒 | Daily study goal |
| GET | `/api/dashboard` 🔒 | Counts, streak, recent activity, usage |
| GET | `/api/progress` 🔒 | Quiz and study progress |
| GET | `/api/search?q=` 🔒 | Search the user's own content |

## Documents
| Method | Path | Description |
|---|---|---|
| POST | `/api/documents/upload` 🔒 | Register an uploaded file (type and size checked against the plan) |
| POST | `/api/documents/youtube` 🔒 | Add a YouTube link |
| POST | `/api/documents/web` 🔒 | Add a web link |
| GET | `/api/documents` 🔒 | List (pagination, filters) |
| GET / PATCH / DELETE | `/api/documents/:id` 🔒 | Read, rename, delete |

## Study content
| Method | Path | Description |
|---|---|---|
| POST / GET | `/api/flashcards/sets` 🔒 | Create, list sets |
| GET / PATCH / DELETE | `/api/flashcards/sets/:id` 🔒 | Read, update, delete a set |
| POST | `/api/flashcards/sets/:id/cards` 🔒 | Add a card |
| PATCH / DELETE | `/api/flashcards/cards/:id` 🔒 | Update, delete a card |
| POST / GET | `/api/quizzes` 🔒 | Create, list quizzes |
| GET / DELETE | `/api/quizzes/:id` 🔒 | Read (with questions), delete |
| POST / GET | `/api/quizzes/:id/attempts` 🔒 | Submit an attempt (score calculated by the server), list attempts |
| POST / GET | `/api/notes` 🔒 | Create, list notes |
| GET / PUT / DELETE | `/api/notes/:id` 🔒 | Read, update, delete |
| GET | `/api/notes/:id/export?format=txt|md` 🔒 | Download a note |
| POST / GET | `/api/chat/sessions` 🔒 | Create, list chat sessions |
| GET / DELETE | `/api/chat/sessions/:id` 🔒 | Read with messages, delete |
| POST | `/api/chat/sessions/:id/messages` 🔒 | Save a message |
| POST / GET | `/api/projects` 🔒 | Create, list projects |
| GET / PUT / DELETE | `/api/projects/:id` 🔒 | Read, update, delete |

## Plans, usage and payments
| Method | Path | Description |
|---|---|---|
| GET | `/api/plans` | Free and Pro plans |
| GET | `/api/usage` 🔒 | Today's usage and limit |
| GET | `/api/subscription` 🔒 | Current plan and expiry |
| POST | `/api/payments/checkout` 🔒 | Start a sandbox Pro payment |
| POST | `/api/payments/callback` | Gateway callback, verified with HMAC-SHA256 |
| POST | `/api/payments/sandbox/complete` 🔒 | Sandbox simulator (success or failure) |
| GET | `/api/payments` 🔒 | Payment history |

## Admin
| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/users` 🛡 | List and search users |
| PATCH | `/api/admin/users/:id/status` 🛡 | Suspend or activate |
| GET | `/api/admin/activity` 🛡 | Activity log |
| GET | `/api/admin/reports?format=json|csv` 🛡 | Usage report |
| GET / PUT | `/api/admin/plans`, `/api/admin/plans/:id` 🛡 | View, change plan limits |
| GET | `/api/admin/payments` 🛡 | All payments |

## AI endpoints (stubs, Week 08)
`POST /api/flashcards/generate`, `/api/quizzes/generate`, `/api/notes/generate`, `/api/chat/pdf`, `/api/chat/youtube`, `/api/tutor/chat`, `/api/answers`, `/api/projects/ideas`, `/api/projects/outline`, `/api/projects/draft` 🔒. They check authentication and the daily limit (429 `DAILY_LIMIT_REACHED`), then return 501.
