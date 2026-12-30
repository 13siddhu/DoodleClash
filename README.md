# DOODLE CLASH

**Draw it. Guess it. Win it.**

A multi-tenant workplace gaming platform where organizations register independently, onboard employees through verified email invitations, play real-time multiplayer drawing & guessing games, schedule team sessions, track company leaderboards, and run internal tournaments.

---

## Core Features

- **Multi-Tenant Workspaces**: Isolated company environments modeled via explicit `memberships` join table and tenant-leading indexes on every tenant-scoped entity (PostgreSQL RLS-ready). Supports users belonging to multiple companies.
- **Secure Authentication & Onboarding**: Company registration (first user becomes `COMPANY_ADMIN`), Argon2id password hashing, SHA-256-hashed single-use email verification tokens (Resend integration), short-lived `HS256` JWT access tokens (kept in memory on client), opaque `HttpOnly` refresh token cookies with rotation & family-wide reuse detection, single & bulk employee invitations, and RBAC.
- **Real-Time Multiplayer Engine**: Authoritative Node.js + Express + Socket.IO server hosting 3–8 player rooms with unique shareable room codes, CSPRNG draw rotation (everyone draws before repeating), 3-word secret picker restricted strictly to the drawer, normalized `0..1` HTML5 Canvas stroke synchronization (desktop mouse + mobile touch), server-side timers, normalized guess validation, live leaderboard updates, disconnect grace periods, reconnect stroke replay, and stale-socket rejection.
- **Scoring Rules** *(configurable via `games.config`)*:
  - Correct guess: `500 + (10 × seconds remaining)` (max once per player per round)
  - Drawer reward: `100 × number of correct guessers`
  - Round timer: `60` seconds default (server-authoritative `endsAt`)
- **Company Leaderboards**: All-time, current-month, and current-week rankings calculated from completed company games (total points, games played, wins, correct guesses, average/game, tie-aware ranks).
- **Internal Tournaments**: Admin-created company competitions with registration limits, start/grouping, tournament-linked multiplayer rooms that automatically feed results back into tournament standings (server-only hook), completion/winner announcement, and cancellation.
- **Dashboards, Scheduling & Game History**: Real database-backed Admin & Employee dashboards, game scheduling (default timezone `Asia/Kolkata`) with idempotent `GameEvent` creation and participant registration, and company/personal game history with round recaps (secret words revealed only after round completion).

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 6, TypeScript (strict), Tailwind CSS v4, React Router v7, Socket.IO Client |
| Backend | Node.js (>=20), Express 5, TypeScript (strict), Socket.IO, Zod |
| Database | Supabase PostgreSQL, Prisma ORM (`v6`) |
| Auth & Email | JWT (`HS256`), Argon2id, opaque SHA-256 refresh cookies, Resend |
| Deployment Targets | Vercel (Frontend), Render (Backend), Supabase (PostgreSQL) |

Architecture: **single modular monolith** (no NestJS, Docker, Kubernetes, Redis, or microservices).

---

## Architecture Overview

```text
React + Vite (Vercel)
   ├── REST (HTTPS, Bearer JWT + HttpOnly refresh cookie) ──► Express 5 API (Render)
   └── WebSocket (JWT handshake + X-Company-Id)           ──► Socket.IO Gateway (same server)
                                                                 │
                                        ┌────────────────────────┴─────────────────────────┐
                                        ▼                                                  ▼
                         In-Memory GameManager                              Prisma ORM (Services)
                  (timers, stroke buffer, rate limits)                    (users, memberships, rooms,
                  (no per-stroke DB writes; clean shutdown)                rounds, scores, tournaments,
                                                                           schedules, events)
                                                                                           │
                                                                                           ▼
                                                                             Supabase PostgreSQL
                                                                           (16 tables, RLS-ready)
```

### Repository Structure

```text
doodle-clash/
├── frontend/
│   ├── vercel.json              # SPA route rewrites for Vercel
│   └── src/
│       ├── app/                 # Router & providers
│       ├── components/          # AppShell, AuthLayout, ProtectedRoute, UI primitives
│       ├── features/
│       │   ├── auth/            # AuthContext, Login, Register, VerifyEmail, Profile
│       │   ├── companies/       # CompanySettingsPage
│       │   ├── dashboard/       # LandingPage, Admin & Employee DashboardPage
│       │   ├── employees/       # EmployeesPage
│       │   ├── invitations/     # InvitationsPage, AcceptInvitationPage
│       │   ├── games/           # GameLobby, GameRoom, DrawingCanvas, Schedules, History, socket
│       │   ├── leaderboard/     # LeaderboardPage
│       │   └── tournaments/     # TournamentsPage, TournamentDetailPage
│       ├── lib/                 # api.ts (in-memory JWT + cookie auto-refresh), config.ts
│       └── types/               # Shared API contracts
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma        # 16-table multi-tenant PostgreSQL schema
│   │   ├── migrations/          # Initial SQL migration
│   │   └── seed.ts              # Game catalog & 85 secret words
│   ├── tests/                   # Automated HTTP + real Socket.IO integration tests
│   └── src/
│       ├── config/              # Zod env validation, Prisma singleton
│       ├── middleware/          # authenticate, tenant (requireActiveCompany/Role), validate, errorHandler
│       ├── game-engine/         # config, types, schemas, scoring, word-bank, game-manager
│       ├── realtime/            # events constants & JWT-authenticated Socket.IO gateway
│       ├── modules/             # auth, companies, invitations, rooms, leaderboard, tournaments, game-events, notifications
│       ├── utils/               # Argon2id/SHA-256 crypto, JWT helpers, AppError
│       ├── app.ts               # Express application factory
│       └── server.ts            # HTTP + Socket.IO + tournament hook + graceful shutdown
├── .env.example
└── .gitignore
```

---

## Local Setup

```bash
# 1. Copy environment templates (never commit .env files)
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 2. Fill in backend/.env:
#    DATABASE_URL, DIRECT_URL, JWT_ACCESS_SECRET (32+ chars),
#    JWT_REFRESH_SECRET (32+ chars), optional RESEND_API_KEY & EMAIL_FROM

# 3. Install workspace dependencies
npm install

# 4. Generate Prisma client, deploy migrations, seed 85 game words
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed

# 5. Start backend (:4000) and frontend (:5173) in separate terminals
npm run dev:backend
npm run dev:frontend
```

## Local Demo Credentials (Development Only)

For local testing on the seeded `doodle_clash` PostgreSQL database, a fictional Indian demo company (**Zenalyst**, timezone `Asia/Kolkata`) can be used with these accounts:

| Name | Email | Role |
| --- | --- | --- |
| Aarav Sharma | `aarav.sharma@yopmail.com` | `COMPANY_ADMIN` |
| Priya Verma | `priya.verma@yopmail.com` | `EMPLOYEE` |
| Rohan Mehta | `rohan.mehta@yopmail.com` | `EMPLOYEE` |
| Ananya Gupta | `ananya.gupta@yopmail.com` | `EMPLOYEE` |

- **Temporary development password (all 4 accounts)**: `DoodleClash@2026!`
- **Pre-created 4-player waiting room code**: `XDBJMN` (*Zenalyst Friday Warmup*) — or create a new room from **Play Arena**.
- **Security note**: These are **fictional local development accounts using public disposable Yopmail inboxes**. Never use them in production or for confidential data. Real Yopmail delivery via Resend requires a verified custom sending domain (`EMAIL_FROM` cannot use `onboarding@resend.dev` for external recipients).

---

## Verification & Build Commands

```bash
npm run typecheck             # TypeScript strict checks (backend + frontend)
npm run build                 # Production builds (backend tsc + frontend vite build)
npm --workspace=backend test  # All automated HTTP & Socket.IO tests (in-memory DB test double)
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Server port (default `4000`) |
| `NODE_ENV` | No | `development` / `test` / `production` |
| `DATABASE_URL` | Yes | Supabase PostgreSQL pooled URL (port `6543`, `?pgbouncer=true&connection_limit=1`) |
| `DIRECT_URL` | Yes | Supabase PostgreSQL direct URL (port `5432`) for Prisma migrations |
| `FRONTEND_URL` | Yes | Frontend origin used in email verification & invitation links |
| `CORS_ORIGINS` | Yes | Comma-separated list of allowed origins (REST + Socket.IO + CSRF check) |
| `JWT_ACCESS_SECRET` | Yes | Random secret (≥32 chars) signing `HS256` access tokens |
| `JWT_REFRESH_SECRET` | Yes | Random secret (≥32 chars) reserved for token security config |
| `JWT_ACCESS_EXPIRES_IN` | No | Access JWT lifetime (default `15m`) |
| `JWT_REFRESH_EXPIRES_IN` | No | Refresh cookie lifetime (default `7d`) |
| `COOKIE_SECURE` | Prod | `true` in HTTPS deployments (enforced when `COOKIE_SAME_SITE=none`) |
| `COOKIE_SAME_SITE` | Prod | `lax` locally / same-domain; `none` for cross-origin Vercel ↔ Render HTTPS |
| `INVITATION_EXPIRES_HOURS` | No | Default `72` |
| `VERIFICATION_TOKEN_EXPIRES_HOURS` | No | Default `24` |
| `RESEND_API_KEY` | Email | Resend API key; if blank, API honestly reports `RESEND_NOT_CONFIGURED` |
| `EMAIL_FROM` | Email | Verified Resend sender address |

### Frontend (`frontend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Yes | Backend REST base URL (e.g. `https://<api>.onrender.com/api/v1`) |
| `VITE_SOCKET_URL` | Yes | Backend Socket.IO origin (e.g. `https://<api>.onrender.com`) |

---

## API Overview (`/api/v1`)

- **Health**: `GET /health`
- **Auth**: `POST /auth/register-company`, `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`
- **Companies**: `GET /companies/current`, `PATCH /companies/current` *(admin)*, `GET /companies/current/members` *(admin)*, `GET /companies/current/members/:id` *(admin)*, `PATCH /companies/current/members/:id` *(admin)*
- **Invitations**: `POST /invitations` *(admin)*, `POST /invitations/bulk` *(admin)*, `GET /invitations` *(admin)*, `POST /invitations/:id/resend` *(admin)*, `DELETE /invitations/:id` *(admin)*, `GET /invitations/verify/:token` *(public)*, `POST /invitations/accept` *(public/auth)*
- **Rooms**: `POST /rooms`, `GET /rooms`, `POST /rooms/join`, `GET /rooms/by-code/:code`, `GET /rooms/:id`
- **Leaderboard**: `GET /leaderboard?period=all|month|week&limit=50&offset=0`, `GET /leaderboard/me?period=all|month|week`
- **Tournaments**: `GET /tournaments`, `POST /tournaments` *(admin)*, `GET /tournaments/:id`, `PATCH /tournaments/:id` *(admin)*, `POST /tournaments/:id/start` *(admin)*, `POST /tournaments/:id/cancel` *(admin)*, `POST /tournaments/:id/complete` *(admin)*, `POST /tournaments/:id/rooms` *(admin)*, `POST /tournaments/:id/register`, `DELETE /tournaments/:id/register`
- **Scheduling, History & Dashboards**: `GET /schedules`, `POST /schedules` *(admin)*, `PATCH /schedules/:id` *(admin)*, `POST /schedules/:id/cancel` *(admin)*, `POST /schedules/:id/register`, `DELETE /schedules/:id/register`, `GET /history?scope=me|company`, `GET /history/:id`, `GET /dashboard/admin` *(admin)*, `GET /dashboard/me`

---

## Socket.IO Events

- **Client → Server**: `room:join`, `room:leave`, `game:ready`, `game:start`, `word:select`, `draw:stroke`, `draw:clear`, `guess:submit`, `game:next-round`
- **Server → Client**: `system:connected`, `room:state`, `player:joined`, `player:left`, `game:started`, `round:started`, `round:timer`, `draw:stroke`, `draw:cleared`, `guess:correct`, `guess:incorrect`, `round:ended`, `leaderboard:updated`, `game:ended`

All connections require a valid JWT and active database-verified company membership. Secret words and word choices are emitted strictly to the active drawer's socket.

---

## Deployment Sequence

1. **Supabase PostgreSQL**: Create a project, copy the pooled (`6543`) and direct (`5432`) URLs. From `backend/`, run:
   ```bash
   DATABASE_URL="..." DIRECT_URL="..." npx prisma migrate deploy
   DATABASE_URL="..." DIRECT_URL="..." npm run prisma:seed
   ```
2. **Render (Backend)**: Deploy repository with root `backend/`, build command `npm install --include=dev && npx prisma generate && npm run build`, start command `npm start`. Set all backend env vars above (`NODE_ENV=production`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, `FRONTEND_URL=https://<your-vercel-app>`, `CORS_ORIGINS=https://<your-vercel-app>`). Health check path: `/api/v1/health`.
3. **Vercel (Frontend)**: Import repository with root `frontend/` (uses included `vercel.json` for SPA routing), build command `npm run build`, output directory `dist`. Set `VITE_API_URL` and `VITE_SOCKET_URL` pointing to your Render backend URL.
4. **Post-deploy verification**: Test `/api/v1/health` (`database.connected: true`, `email.configured: true`), register a company, verify email via Resend, invite 2+ teammates, and play a 3-player game end-to-end.

---

## Known Limitations & Design Tradeoffs

- **Single-node active room state**: Live game rooms, stroke replay buffers, and timers run in memory inside the Node.js process (no Redis, per assignment constraints). Server restarts clear in-progress rooms; completed games/scores persist in PostgreSQL.
- **Third-party cookies across `*.vercel.app` ↔ `*.onrender.com`**: Strict browsers (Safari ITP, Brave) may block `SameSite=None` refresh cookies cross-site. For production scale, put frontend and API under the same parent domain (e.g., `app.example.com` + `api.example.com` with `SameSite=Lax`) or proxy `/api` through Vercel rewrites.
- **Recurring schedules**: The schema and API accept `scheduleType: 'RECURRING'`, and events use `idempotency_key` to prevent duplicates; automated background cron recurrence generation is deferred to a future worker/cron job.
- **PostgreSQL RLS**: Schema is RLS-ready (`company_id` on every tenant-scoped table), while tenant isolation is currently enforced at the application middleware/service layer.
- **Pending live verification**: Live Supabase migration/seed execution, live Resend delivery, deployed Vercel/Render endpoints, and real Chrome/mobile browser checks have not been run in this environment because credentials and remote browser debugging are unavailable.
