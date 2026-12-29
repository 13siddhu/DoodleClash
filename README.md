# DOODLE CLASH

**Draw it. Guess it. Win it.**

A multi-tenant workplace gaming platform where organizations register independently, invite employees via verified email onboarding, host real-time multiplayer drawing & guessing games, schedule events, and run internal tournaments.

## Architecture Overview

Doodle Clash is built as a modular monolith in a single npm workspace monorepo:

- **`frontend/`**: React 19 + Vite + TypeScript + Tailwind CSS + React Router + Socket.IO Client
- **`backend/`**: Node.js + Express + TypeScript + Socket.IO + Prisma ORM
- **Database**: Supabase PostgreSQL (tenant-isolated schema with `company_id` on every tenant-scoped entity, RLS-ready)

## Project Structure

```
doodle-clash/
├── frontend/
│   └── src/
│       ├── app/          # App shell, routing, providers
│       ├── components/   # Shared UI components
│       ├── features/     # Domain modules (auth, companies, employees, invitations, dashboard, games, leaderboard, tournaments)
│       ├── lib/          # API client and configuration
│       ├── hooks/        # Reusable React hooks
│       ├── types/        # Shared frontend types & API contracts
│       ├── utils/        # Helpers
│       └── styles/       # Global styles & Tailwind theme
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma # Multi-tenant PostgreSQL schema
│   │   ├── migrations/   # SQL migrations
│   │   └── seed.ts       # Initial game & secret word bank seed
│   └── src/
│       ├── config/       # Env validation, Prisma client, CORS
│       ├── modules/      # Domain modules (auth, companies, memberships, invitations, games, game-events, rooms, tournaments, leaderboard, notifications)
│       ├── realtime/     # Socket.IO server & event handlers
│       ├── game-engine/  # Authoritative server-side game logic
│       ├── middleware/   # Error handling, auth, tenant isolation
│       ├── types/        # Backend domain types
│       ├── utils/        # Shared helpers
│       ├── app.ts        # Express application factory
│       └── server.ts     # HTTP + Socket.IO entrypoint
├── .env.example
└── .gitignore
```

## Setup (Local Development)

1. Copy environment templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
2. Set `DATABASE_URL` and `DIRECT_URL` in `backend/.env` to your Supabase PostgreSQL (or local PostgreSQL) connection strings.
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
5. Start backend and frontend in separate terminals:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```

## Security Notes

- Secret words live exclusively in the internal `game_words` table and `game_rounds.secret_word` column and are never exposed through public API responses.
- Invitation, verification, and refresh tokens are stored strictly as SHA-256 hashes (`token_hash`).
- Multi-tenant isolation is modeled via an explicit `memberships` join table and direct `company_id` foreign keys on all tenant-scoped tables, keeping the schema ready for PostgreSQL Row Level Security (RLS).

## Development Phases

1. Project Foundation and Database Architecture (Complete — pending live Supabase/Postgres migration verification)
2. Authentication, Company Management and Employee Onboarding
3. Doodle Clash Multiplayer Game Engine
4. Game Experience, Leaderboards and Tournaments
5. Company Dashboard, Scheduling and Product Polish
6. Testing, Deployment, Documentation and Submission
