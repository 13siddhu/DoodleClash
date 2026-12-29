import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { PrismaClient } from '@prisma/client';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-12345';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-67890';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAME_SITE = 'lax';
process.env.FRONTEND_URL = 'http://localhost:5173';

const { createApp } = await import('../src/app.js');
const { createAuthenticateMiddleware } = await import('../src/middleware/authenticate.js');
const { createRequireActiveCompany } = await import('../src/middleware/tenant.js');
const {
  createDashboardRouter,
  createHistoryRouter,
  createSchedulesRouter,
} = await import('../src/modules/game-events/game-events.routes.js');
const { GameEventsService } = await import('../src/modules/game-events/game-events.service.js');
const { signAccessToken } = await import('../src/utils/jwt.js');

type Row = Record<string, any>;
const uuid = () => crypto.randomUUID();
const clone = <T>(v: T): T => (v === null || v === undefined ? v : structuredClone(v));

function matchWhere(row: Row, where: Row | undefined, db: P5TestDb): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (k === 'companyId_userId') {
      if (row.companyId !== cond.companyId || row.userId !== cond.userId) return false;
      continue;
    }
    if (k === 'company' && row.companyId) {
      const comp = db.companies.get(row.companyId);
      if (!comp || !matchWhere(comp, cond, db)) return false;
      continue;
    }
    if (k === 'participants' && cond?.some) {
      const list = Array.from(db.gameParticipants.values()).filter((p) => p.roomId === row.id);
      if (!list.some((p) => matchWhere(p, cond.some, db))) return false;
      continue;
    }
    const val = row[k];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('not' in cond && val === cond.not) return false;
      if ('in' in cond && Array.isArray(cond.in) && !cond.in.includes(val)) return false;
      if ('gt' in cond && !(val instanceof Date && val.getTime() > cond.gt.getTime())) return false;
      if ('gte' in cond && !(val instanceof Date && val.getTime() >= cond.gte.getTime())) return false;
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

class P5TestDb {
  companies = new Map<string, Row>();
  users = new Map<string, Row>();
  memberships = new Map<string, Row>();
  invitations = new Map<string, Row>();
  games = new Map<string, Row>();
  gameSchedules = new Map<string, Row>();
  gameEvents = new Map<string, Row>();
  gameRooms = new Map<string, Row>();
  gameParticipants = new Map<string, Row>();
  gameRounds = new Map<string, Row>();
  tournaments = new Map<string, Row>();
  tournamentParticipants = new Map<string, Row>();

  private hydrate(table: string, row: Row, spec: any): Row {
    const out = clone(row);
    const inc = spec?.include;
    const sel = spec?.select;
    if (inc?.company && row.companyId) out.company = clone(this.companies.get(row.companyId) ?? null);
    if ((inc?.user || sel?.user) && row.userId) out.user = clone(this.users.get(row.userId) ?? null);
    if (inc?.drawer && row.drawerUserId) out.drawer = clone(this.users.get(row.drawerUserId) ?? null);
    if (inc?.tournament && row.tournamentId) out.tournament = clone(this.tournaments.get(row.tournamentId) ?? null);
    if (table === 'gameSchedules' && inc?.events) {
      out.events = Array.from(this.gameEvents.values())
        .filter((e) => e.scheduleId === row.id)
        .map((e) => this.hydrate('gameEvents', e, inc.events));
    }
    if (table === 'gameEvents' && inc?.rooms) {
      out.rooms = Array.from(this.gameRooms.values())
        .filter((r) => r.gameEventId === row.id)
        .map((r) => this.hydrate('gameRooms', r, inc.rooms));
    }
    if (table === 'gameRooms' && (inc?.participants || sel?.participants)) {
      const pSpec = inc?.participants ?? sel?.participants;
      out.participants = Array.from(this.gameParticipants.values())
        .filter((p) => p.roomId === row.id)
        .map((p) => this.hydrate('gameParticipants', p, pSpec));
    }
    if (table === 'gameRooms' && inc?.rounds) {
      out.rounds = Array.from(this.gameRounds.values())
        .filter((r) => r.roomId === row.id)
        .map((r) => this.hydrate('gameRounds', r, inc.rounds));
    }
    if (table === 'tournaments' && inc?.participants) {
      out.participants = Array.from(this.tournamentParticipants.values())
        .filter((p) => p.tournamentId === row.id)
        .map((p) => clone(p));
    }
    return out;
  }

  private delegate(name: keyof P5TestDb & string) {
    const map = this[name] as Map<string, Row>;
    const self = this;
    return {
      async findUnique(args: any) {
        const hit = Array.from(map.values()).find((r) => matchWhere(r, args.where, self));
        return hit ? self.hydrate(name, hit, args) : null;
      },
      async findFirst(args: any) {
        const hit = Array.from(map.values()).find((r) => matchWhere(r, args?.where, self));
        return hit ? self.hydrate(name, hit, args) : null;
      },
      async findMany(args: any = {}) {
        let list = Array.from(map.values()).filter((r) => matchWhere(r, args?.where, self));
        if (args?.take) list = list.slice(0, args.take);
        return list.map((r) => self.hydrate(name, r, args));
      },
      async count(args: any = {}) {
        return Array.from(map.values()).filter((r) => matchWhere(r, args?.where, self)).length;
      },
      async create(args: any) {
        const now = new Date();
        const row: Row = { id: uuid(), createdAt: now, updatedAt: now, ...args.data };
        map.set(row.id, row);
        return self.hydrate(name, row, args);
      },
      async update(args: any) {
        const hit = Array.from(map.values()).find((r) => matchWhere(r, args.where, self));
        if (!hit) throw new Error(`Not found in ${name}`);
        const updated = { ...hit, ...args.data, updatedAt: new Date() };
        map.set(hit.id, updated);
        return self.hydrate(name, updated, args);
      },
    };
  }

  asPrisma(): PrismaClient {
    const client: any = {
      company: this.delegate('companies'),
      user: this.delegate('users'),
      membership: this.delegate('memberships'),
      invitation: this.delegate('invitations'),
      game: this.delegate('games'),
      gameSchedule: this.delegate('gameSchedules'),
      gameEvent: this.delegate('gameEvents'),
      gameRoom: this.delegate('gameRooms'),
      gameParticipant: this.delegate('gameParticipants'),
      gameRound: this.delegate('gameRounds'),
      tournament: this.delegate('tournaments'),
      tournamentParticipant: this.delegate('tournamentParticipants'),
      async $transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
        return fn(client);
      },
    };
    return client as PrismaClient;
  }
}

describe('Phase 5: Dashboards, Game Scheduling & History', () => {
  let db: P5TestDb;
  let server: http.Server;
  let baseUrl: string;
  let companyAId: string;
  let companyBId: string;
  let adminAToken: string;
  let empAToken: string;
  let adminBToken: string;
  let completedRoomAId: string;

  function addUser(name: string, companyId: string, role: 'COMPANY_ADMIN' | 'EMPLOYEE') {
    const id = uuid();
    const mId = uuid();
    db.users.set(id, { id, email: `${name.toLowerCase()}@test.local`, displayName: name, avatarColor: '#4F46E5', avatarUrl: null, status: 'ACTIVE', platformRole: 'USER' });
    db.memberships.set(mId, { id: mId, companyId, userId: id, role, status: 'ACTIVE', joinedAt: new Date() });
    return {
      id,
      token: signAccessToken({ userId: id, email: `${name.toLowerCase()}@test.local`, platformRole: 'USER', activeCompanyId: companyId }),
    };
  }

  before(async () => {
    db = new P5TestDb();
    const prisma = db.asPrisma();

    companyAId = uuid();
    companyBId = uuid();
    const gameId = uuid();
    db.companies.set(companyAId, { id: companyAId, name: 'Acme', slug: 'acme', status: 'ACTIVE' });
    db.companies.set(companyBId, { id: companyBId, name: 'Beta', slug: 'beta', status: 'ACTIVE' });
    db.games.set(gameId, { id: gameId, slug: 'doodle-clash', name: 'Doodle Clash', isActive: true });

    const adminA = addUser('AdminA', companyAId, 'COMPANY_ADMIN');
    const empA = addUser('EmpA', companyAId, 'EMPLOYEE');
    const adminB = addUser('AdminB', companyBId, 'COMPANY_ADMIN');
    adminAToken = adminA.token;
    empAToken = empA.token;
    adminBToken = adminB.token;

    // Seed completed game room in Company A with 1 completed round + 1 still-drawing round (secret word must NOT leak!)
    completedRoomAId = uuid();
    db.gameRooms.set(completedRoomAId, {
      id: completedRoomAId,
      companyId: companyAId,
      gameId,
      code: 'HIST01',
      name: 'Friday Clash',
      mode: 'INSTANT',
      status: 'COMPLETED',
      totalRounds: 2,
      startedAt: new Date(Date.now() - 3600_000),
      endedAt: new Date(),
    });
    db.gameParticipants.set(uuid(), { id: uuid(), companyId: companyAId, roomId: completedRoomAId, userId: empA.id, status: 'ACTIVE', totalScore: 1200, correctGuesses: 2 });
    db.gameRounds.set(uuid(), { id: uuid(), roomId: completedRoomAId, roundNumber: 1, drawerUserId: empA.id, status: 'COMPLETED', secretWord: 'rocket', correctGuesserCount: 2, completedAt: new Date() });
    db.gameRounds.set(uuid(), { id: uuid(), roomId: completedRoomAId, roundNumber: 2, drawerUserId: empA.id, status: 'DRAWING', secretWord: 'topsecret', correctGuesserCount: 0, completedAt: null });

    const authGuard = createAuthenticateMiddleware(prisma);
    const tenantGuard = createRequireActiveCompany(prisma);
    const service = new GameEventsService(prisma);

    const app = createApp({
      schedules: createSchedulesRouter({ service, authenticate: authGuard, requireActiveCompany: tenantGuard }),
      history: createHistoryRouter({ service, authenticate: authGuard, requireActiveCompany: tenantGuard }),
      dashboard: createDashboardRouter({ service, authenticate: authGuard, requireActiveCompany: tenantGuard }),
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        assert.ok(addr && typeof addr === 'object');
        baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function req(path: string, token: string, init: RequestInit = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...init.headers },
    });
    return { status: res.status, json: (await res.json()) as any };
  }

  it('enforces RBAC on admin vs employee dashboards and returns real metrics', async () => {
    assert.equal((await req('/dashboard/admin', empAToken)).status, 403);

    const adminDash = await req('/dashboard/admin', adminAToken);
    assert.equal(adminDash.status, 200);
    assert.equal(adminDash.json.data.stats.activeEmployees, 2);
    assert.equal(adminDash.json.data.stats.gamesCompleted, 1);
    assert.equal(adminDash.json.data.leaderboardPreview[0].totalPoints, 1200);

    const empDash = await req('/dashboard/me', empAToken);
    assert.equal(empDash.status, 200);
    assert.equal(empDash.json.data.personalStats.totalPoints, 1200);
    assert.equal(empDash.json.data.personalStats.rank, 1);
  });

  it('handles game scheduling lifecycle, RBAC, duplicate prevention & cross-company isolation', async () => {
    const futureIso = new Date(Date.now() + 2 * 3600_000).toISOString();
    const pastIso = new Date(Date.now() - 3600_000).toISOString();

    // Employee cannot create schedule
    assert.equal(
      (await req('/schedules', empAToken, { method: 'POST', body: JSON.stringify({ title: 'Hack', startsAt: futureIso }) })).status,
      403,
    );

    // Past date rejected
    assert.equal(
      (await req('/schedules', adminAToken, { method: 'POST', body: JSON.stringify({ title: 'Past', startsAt: pastIso }) })).status,
      400,
    );

    // Invalid player limits rejected
    assert.equal(
      (await req('/schedules', adminAToken, { method: 'POST', body: JSON.stringify({ title: 'Bad', startsAt: futureIso, minPlayers: 6, maxPlayers: 4 }) })).status,
      400,
    );

    // Valid schedule created with default Asia/Kolkata timezone
    const created = await req('/schedules', adminAToken, {
      method: 'POST',
      body: JSON.stringify({ title: 'Sprint Retro Draw', startsAt: futureIso, maxPlayers: 6 }),
    });
    assert.equal(created.status, 201);
    const sid = created.json.data.schedule.id;
    assert.equal(created.json.data.schedule.timezone, 'Asia/Kolkata');
    assert.ok(created.json.data.schedule.roomCode);

    // Cross-company registration & cancel blocked with 404
    assert.equal((await req(`/schedules/${sid}/register`, adminBToken, { method: 'POST' })).status, 404);
    assert.equal((await req(`/schedules/${sid}/cancel`, adminBToken, { method: 'POST' })).status, 404);

    // Employee registers once; duplicate registration rejected
    const reg = await req(`/schedules/${sid}/register`, empAToken, { method: 'POST' });
    assert.equal(reg.status, 200);
    assert.equal(reg.json.data.schedule.isRegistered, true);
    assert.equal(reg.json.data.schedule.registeredCount, 1);

    const dup = await req(`/schedules/${sid}/register`, empAToken, { method: 'POST' });
    assert.equal(dup.status, 409);

    // Admin edits title
    const edited = await req(`/schedules/${sid}`, adminAToken, {
      method: 'PATCH',
      body: JSON.stringify({ title: 'Updated Sprint Draw' }),
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.json.data.schedule.title, 'Updated Sprint Draw');

    // Admin cancels -> further registration rejected
    const cancelled = await req(`/schedules/${sid}/cancel`, adminAToken, { method: 'POST' });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.data.schedule.status, 'CANCELLED');
    assert.equal((await req(`/schedules/${sid}/register`, empAToken, { method: 'POST' })).status, 409);
  });

  it('enforces tenant isolation and round secret-word secrecy in game history', async () => {
    const compHist = await req('/history?scope=company', empAToken);
    assert.equal(compHist.status, 200);
    assert.equal(compHist.json.data.history.length, 1);
    assert.equal(compHist.json.data.history[0].myScore, 1200);

    // Cross-company detail returns 404
    assert.equal((await req(`/history/${completedRoomAId}`, adminBToken)).status, 404);

    // Same-company detail reveals COMPLETED round secretWord, hides DRAWING round secretWord!
    const detail = await req(`/history/${completedRoomAId}`, empAToken);
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.game.rounds[0].secretWord, 'rocket');
    assert.equal(detail.json.data.game.rounds[1].secretWord, null);
  });
});

