# DOODLE CLASH

**Draw it. Guess it. Win it.**

A multi-tenant workplace gaming platform where organizations register independently, invite employees via verified email onboarding, host real-time multiplayer drawing & guessing games, schedule events, and run internal tournaments.

## Architecture Overview

Doodle Clash is built as a modular monolith in a single npm workspace monorepo:

- **`frontend/`**: React 19 + Vite + TypeScript + Tailwind CSS v4 + React Router v7 + Socket.IO Client
- **`backend/`**: Node.js + Express 5 + TypeScript + Socket.IO + Prisma ORM + Argon2id + Resend
- **Database**: Supabase PostgreSQL (tenant-isolated schema with `company_id` on every tenant-scoped entity, RLS-ready)

## Project Structure

```
doodle-clash/
├── frontend/
│   └── src/
│       ├── app/          # Router and app shell
│       ├── components/   # AppShell, AuthLayout, ProtectedRoute, UI primitives
│       ├── features/     # auth, companies, dashboard, employees, invitations, games, leaderboard, tournaments
│       ├── lib/          # API client (in-memory JWT + automatic refresh) and config
│       ├── types/        # Shared frontend types & API contracts
│       └── styles/       # Global styles & Tailwind theme
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma # Multi-tenant PostgreSQL schema
│   │   ├── migrations/   # Initial SQL migration
│   │   └── seed.ts       # Game catalog & secret word bank seed
│   ├── tests/            # Automated Phase 2 auth, RBAC, tenant & invitation tests
│   └── src/
│       ├── config/       # Zod env validation, Prisma singleton
│       ├── modules/      # auth, companies, invitations, notifications (+ Phase 3+ placeholders)
│       ├── middleware/   # authenticate, tenant (requireActiveCompany, requireCompanyRole), validate, errorHandler
│       ├── utils/        # Argon2id/SHA-256 crypto, JWT signing/verification, error helpers
│       ├── types/        # Express augmentations & API contracts
│       ├── app.ts        # Express application factory
│       └── server.ts     # HTTP + Socket.IO entrypoint
├── .env.example
└── .gitignore
```

## Phase 2 API Endpoints (`/api/v1`)

### Authentication
- `POST /api/v1/auth/register-company` — Register a company + initial `COMPANY_ADMIN` user + verification token
- `POST /api/v1/auth/verify-email` — Single-use email verification activating user, company (if registration), and membership
- `POST /api/v1/auth/resend-verification` — Request a fresh verification link (non-enumerating response)
- `POST /api/v1/auth/login` — Email/password login; returns short-lived JWT and sets `HttpOnly` refresh cookie
- `POST /api/v1/auth/refresh` — Rotates opaque refresh token cookie with reuse detection
- `POST /api/v1/auth/logout` — Revokes refresh token and clears cookie
- `GET /api/v1/auth/me` — Current user profile + all company memberships
- `PATCH /api/v1/auth/me` — Update display name and avatar color

### Company Management
- `GET /api/v1/companies/current` — Active workspace profile + real aggregated member/invite stats (any active member)
- `PATCH /api/v1/companies/current` — Update company profile (`COMPANY_ADMIN` only)
- `GET /api/v1/companies/current/members` — Search/filter company members (`COMPANY_ADMIN` only)
- `GET /api/v1/companies/current/members/:id` — Member detail scoped strictly to active company (`COMPANY_ADMIN` only)
- `PATCH /api/v1/companies/current/members/:id` — Update role or membership status with last-admin protection (`COMPANY_ADMIN` only)

### Invitations
- `POST /api/v1/invitations` — Create single invitation (`COMPANY_ADMIN` only)
- `POST /api/v1/invitations/bulk` — Bulk invite up to 100 emails with deduplication & skip reporting (`COMPANY_ADMIN` only)
- `GET /api/v1/invitations` — List company invitations (`COMPANY_ADMIN` only)
- `POST /api/v1/invitations/:id/resend` — Rotate token hash, extend expiry, resend email (`COMPANY_ADMIN` only)
- `DELETE /api/v1/invitations/:id` — Revoke invitation (`COMPANY_ADMIN` only)
- `GET /api/v1/invitations/verify/:token` — Public safe invitation validation
- `POST /api/v1/invitations/accept` — Accept invitation for new or existing accounts (supports multi-company users)

## Security Design

- **Password hashing**: Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Token storage**: Refresh tokens, email verification tokens, and invitation tokens are generated with `crypto.randomBytes` and stored strictly as SHA-256 hashes (`token_hash`).
- **Session handling**: Short-lived `HS256` JWT access tokens held in memory on the client; opaque refresh tokens stored in `HttpOnly`, `SameSite`, `Secure` (production) cookies with rotation and reuse detection.
- **Tenant isolation**: Every authenticated workspace request resolves the user's `ACTIVE` membership from PostgreSQL via `requireActiveCompany`. Body/query company IDs are ignored; multi-company switching via `X-Company-Id` is always validated against an active DB membership. Cross-company resource lookups return `404` without leaking existence.
- **Secret words**: Reside strictly in internal `game_words` and `game_rounds.secret_word` and are never exposed in public APIs.
- **Email delivery**: Uses Resend (`RESEND_API_KEY`). If unconfigured, the API honestly reports `{ delivered: false, reason: 'RESEND_NOT_CONFIGURED' }` rather than faking delivery.

## Setup (Local Development)

1. Copy environment templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
2. Set `DATABASE_URL`, `DIRECT_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (32+ chars), and optionally `RESEND_API_KEY` + `EMAIL_FROM` in `backend/.env`.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Generate Prisma client, apply migrations, and seed the game word bank:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate:deploy
   npm run prisma:seed
   ```
5. Run backend and frontend:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
6. Run Phase 2 automated tests:
   ```bash
   npm --workspace=backend test
   ```

## Development Phases

1. Project Foundation and Database Architecture — Complete (`62823f1`)
2. Authentication, Company Management and Employee Onboarding — Complete (`fb991e5`)
3. Doodle Clash Multiplayer Game Engine — Complete (pending live Supabase/PostgreSQL verification)
4. Game Experience, Leaderboards and Tournaments — Pending
5. Company Dashboard, Scheduling and Product Polish — Pending
6. Testing, Deployment, Documentation and Submission — Pending

## Phase 3 Multiplayer Architecture

- **Authoritative engine**: `backend/src/game-engine/` (`config.ts`, `scoring.service.ts`, `word-bank.service.ts`, `game-manager.ts`, `schemas.ts`, `types.ts`).
- **REST rooms API**: `POST /api/v1/rooms`, `GET /api/v1/rooms`, `POST /api/v1/rooms/join`, `GET /api/v1/rooms/by-code/:code`, `GET /api/v1/rooms/:id` (all protected by `authenticate` + `requireActiveCompany`).
- **Socket.IO gateway**: `backend/src/realtime/socket.ts` using JWT + active company membership handshake auth, `64 KB` max packet size, Zod validation on every event, private per-socket secret word delivery, stale-socket rejection, and automatic reconnect stroke replay.
- **Client → Server events**: `room:join`, `room:leave`, `game:ready`, `game:start`, `word:select`, `draw:stroke`, `draw:clear`, `guess:submit`, `game:next-round`.
- **Server → Client events**: `room:state`, `player:joined`, `player:left`, `game:started`, `round:started`, `round:timer`, `draw:stroke`, `draw:cleared`, `guess:correct`, `guess:incorrect`, `round:ended`, `leaderboard:updated`, `game:ended`.
- **Frontend**: `GameLobbyPage` (`/play`), `GameRoomPage` (`/play/:code`), and normalized high-DPI touch/mouse `DrawingCanvas` (`frontend/src/features/games/`).
