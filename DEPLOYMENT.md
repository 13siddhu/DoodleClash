# Doodle Clash — Production Deployment Guide

Target architecture:
- **Frontend**: **Vercel** (static Vite SPA build)
- **Backend**: **Persistent single Node.js process in Singapore** (Railway, Render Singapore, or Singapore VPS) serving Express REST APIs + Socket.IO on the same HTTP server
- **Database**: **Neon PostgreSQL** in **Singapore (`aws-ap-southeast-1`)**
- **Email**: **Resend** (with a verified custom domain)

> [!IMPORTANT]
> **Single-instance constraint:** Active multiplayer rooms, stroke replay buffers, and round timers are stored **in memory** inside the Node.js process (no Redis, by design). Run **exactly 1 backend instance/replica**. Do **not** deploy the backend as serverless functions or auto-scale to multiple instances without adding a shared state/pub-sub layer (e.g., Redis adapter).

---

## A. Neon PostgreSQL Setup (Singapore)

1. Sign in to [Neon](https://neon.tech) and create a new project.
2. Select region: **Asia Pacific (Singapore) — `aws-ap-southeast-1`**.
3. Create or note the database name (e.g. `doodle_clash`).
4. From **Connection Details**, copy **both** URLs:
   - **Pooled connection string** (hostname contains `-pooler`) → use for `DATABASE_URL` with `?sslmode=require&pgbouncer=true`.
   - **Direct connection string** (no `-pooler`) → use for `DIRECT_URL` with `?sslmode=require` (used by Prisma migrations).
5. **Apply migrations and seed once** from your machine (never run `prisma migrate reset` on production!):
   ```bash
   cd backend
   DATABASE_URL="<NEON_POOLED_URL>" \
   DIRECT_URL="<NEON_DIRECT_URL>" \
   npx prisma migrate deploy

   DATABASE_URL="<NEON_POOLED_URL>" \
   DIRECT_URL="<NEON_DIRECT_URL>" \
   npm run prisma:seed
   ```
6. Verify in Neon SQL Editor:
   - `17` tables in `public` (`16` application tables + `_prisma_migrations`)
   - `SELECT slug, name FROM games;` → `1` row (`doodle-clash`)
   - `SELECT COUNT(*) FROM game_words;` → `85` rows

---

## B. Backend Deployment (Singapore Persistent Node.js Server)

Recommended providers (both support Singapore + persistent WebSockets):
- **Railway** (region: `Southeast Asia (Singapore)`)
- **Render** (region: `Singapore`) — Web Service *(note: avoid free tier spin-down for live multiplayer games)*
- **Singapore VPS** (Ubuntu + systemd/PM2 + Nginx/Caddy TLS reverse proxy)

### Service Configuration
| Setting | Value |
| --- | --- |
| Root Directory | `backend` |
| Node Version | `>= 20.x` (tested on `v22.16.0`) |
| Build Command | `npm install --include=dev && npx prisma generate && npm run build` |
| Start Command | `npm start` (`node dist/server.js`) |
| Health Check Path | `/api/v1/health` |
| Replicas / Instances | **`1`** (required for in-memory game rooms) |
| Bind Address | `0.0.0.0:$PORT` (configured in `src/server.ts`) |

### Backend Environment Variables
Generate two independent JWT secrets:
```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

| Variable | Example / Production Value | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Enables secure cookie defaults & hides DB error details |
| `PORT` | *(provided by host, e.g. `4000`)* | Express binds to `0.0.0.0:$PORT` |
| `DATABASE_URL` | Neon pooled URL (`-pooler...sslmode=require&pgbouncer=true`) | Runtime queries |
| `DIRECT_URL` | Neon direct URL (`...sslmode=require`) | Prisma migrations |
| `FRONTEND_URL` | `https://your-app.vercel.app` (or custom domain) | Used in email links |
| `CORS_ORIGINS` | `https://your-app.vercel.app` | Comma-separated exact origins. **No `*` wildcard allowed in prod.** |
| `JWT_ACCESS_SECRET` | `<64-char random secret>` | Required, ≥32 chars |
| `JWT_REFRESH_SECRET` | `<64-char random secret>` | Required config slot, ≥32 chars |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Short-lived access JWT |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Opaque DB-hashed refresh cookie |
| `COOKIE_SECURE` | `true` | Mandatory when `COOKIE_SAME_SITE=none` |
| `COOKIE_SAME_SITE` | `none` *(cross-origin)* or `lax` *(same parent domain)* | See Domain section below |
| `INVITATION_EXPIRES_HOURS` | `72` | Optional |
| `VERIFICATION_TOKEN_EXPIRES_HOURS` | `24` | Optional |
| `RESEND_API_KEY` | `re_...` | Leave unset (do not set empty string) if disabled |
| `EMAIL_FROM` | `Doodle Clash <noreply@your-verified-domain.com>` | Must use a domain verified at `resend.com/domains` |

### Operations, WebSockets, Logs & Restarts
- **WebSockets**: Socket.IO shares the same HTTP server (`websocket` + HTTP long-polling fallback). Make sure your host/proxy forwards `Upgrade: websocket` and `Connection: upgrade` headers.
- **Health check**: `GET /api/v1/health` returns `{ status, service, environment, timestamp, uptimeSeconds, database: { configured, connected, latencyMs }, email: { provider, configured } }`. No secrets or stack traces are exposed in production.
- **Graceful shutdown**: On `SIGTERM`/`SIGINT`, the server stops all active game timers (`gameManager.shutdown()`), closes Socket.IO, closes HTTP, disconnects Prisma cleanly, and has a 10-second forced-exit safety timer.
- **Restart behavior**: Active in-progress rooms in memory are cleared on server restart; completed games, rounds, scores, tournaments, schedules, users, and companies persist in Neon PostgreSQL.
- **Logs**: Stream stdout/stderr in your host dashboard for `[doodle-clash-api]`, `[game-manager]`, `[socket]`, `[email]`, and `[tournaments]` prefixed entries.

---

## C. Frontend Deployment (Vercel)

1. Push your repository to GitHub (confirm `.env` files are **not** committed).
2. In **Vercel → Add New Project**, import the repository.
3. Configure project settings:
   | Setting | Value |
   | --- | --- |
   | Framework Preset | `Vite` |
   | Root Directory | `frontend` |
   | Build Command | `npm run build` |
   | Output Directory | `dist` |
   *(SPA fallback routing is already configured in `frontend/vercel.json`.)*
4. Set Vercel Environment Variables (never add backend secrets here!):
   - `VITE_API_URL`: `https://<your-backend-host>/api/v1`
   - `VITE_SOCKET_URL`: `https://<your-backend-host>` *(optional — derived from `VITE_API_URL` origin if omitted)*
5. Click **Deploy**.
6. Update backend `FRONTEND_URL` and `CORS_ORIGINS` to the exact deployed Vercel URL and redeploy the backend.

---

## D. Custom Domains, HTTPS & Refresh Cookies

- **Best reliability (recommended):** Put both services on the same parent domain:
  - Frontend: `https://app.yourdomain.com` (Vercel)
  - Backend: `https://api.yourdomain.com` (Railway/Render/VPS)
  - Set `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=lax` (avoids third-party cookie blocking in Safari ITP, Brave, and strict Firefox privacy modes!).
- **Separate default domains (`*.vercel.app` ↔ `*.onrender.com` / `*.up.railway.app`):**
  - Set `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none`.
  - Include exact origins (with `https://` and no trailing slash) in `CORS_ORIGINS`.
- **WebSockets**: HTTPS pages automatically connect over `wss://` to `VITE_SOCKET_URL`.

---

## E. Production Verification Checklist

After deploying both services, verify each item against the live URLs:

- [ ] `GET https://<backend>/api/v1/health` returns `200`, `database.connected: true`, `email.configured: true`.
- [ ] Opening `https://<frontend>/` shows live API & DB status online with zero console/CORS errors.
- [ ] Refreshing a deep link (e.g. `https://<frontend>/login` or `/play/ABC123`) loads the SPA (no Vercel `404`).
- [ ] Company registration sends a real verification email via Resend.
- [ ] Email verification activates workspace; reusing the link fails (`409`).
- [ ] Login works and persists across page refresh via `HttpOnly` refresh cookie (`/api/v1/auth/refresh`).
- [ ] Company invitations email real recipients, validate email match, and onboard `EMPLOYEE` accounts.
- [ ] Admin can access `/employees`, `/invitations`, `/settings/company`, `/schedules`, `/tournaments`.
- [ ] Employees are blocked (`403` from API + UI redirect) from admin-only routes.
- [ ] Second company cannot access first company's members, invitations, rooms, tournaments, schedules, history, or leaderboard (`403`/`404`).
- [ ] Create instant game room in `/play`, join from **3+ real browsers/phones**, verify WebSocket connects without polling fallback issues.
- [ ] Confirm absent players are excluded when the game starts.
- [ ] Confirm drawer sees 3 word options and secret word; other players cannot see either.
- [ ] Verify smooth mouse & mobile touch drawing sync (no gaps on fast strokes), colors, brush sizes, Eraser, and Clear.
- [ ] Verify guessing, duplicate-score prevention, drawer reward (`+100`/correct guess), server countdown timer, disconnect + reconnect stroke replay, round transitions, and final leaderboard persistence.
- [ ] Confirm completed games appear in `/leaderboard`, `/history`, and dashboards (and feed linked `/tournaments` standings).
- [ ] Run a quick WebSocket sanity check from browser DevTools → Network → `WS` tab (`101 Switching Protocols` on `/socket.io/?EIO=4&transport=websocket`).

---

## F. Known Operational Limitations

1. **Single Node.js instance**: In-memory room/timer state requires running 1 replica. Scaling horizontally requires introducing Socket.IO Redis adapter + externalized room state.
2. **No automated recurring schedule cron**: Recurring schedules are stored in DB with idempotency keys, but automated background event generation requires a future cron/worker.
3. **No forgot-password flow yet**: Not part of the current MVP scope.
4. **PostgreSQL RLS**: Schema is RLS-ready (`company_id` on all tenant-scoped tables); tenant isolation is enforced at the application middleware/service layer.

