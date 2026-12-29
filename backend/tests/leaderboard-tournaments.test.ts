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
const { GameManager } = await import('../src/game-engine/game-manager.js');
const { createAuthenticateMiddleware } = await import('../src/middleware/authenticate.js');
const { createRequireActiveCompany } = await import('../src/middleware/tenant.js');
const { createLeaderboardRouter } = await import('../src/modules/leaderboard/leaderboard.routes.js');
const { LeaderboardService } = await import('../src/modules/leaderboard/leaderboard.service.js');
const { createTournamentsRouter } = await import('../src/modules/tournaments/tournaments.routes.js');
const { TournamentsService } = await import('../src/modules/tournaments/tournaments.service.js');
const { signAccessToken } = await import('../src/utils/jwt.js');

type Row = Record<string, any>;
const uuid = () => crypto.randomUUID();
const clone = <T>(v: T): T => (v === null || v === undefined ? v : structuredClone(v));

function matchWhere(row: Row, where: Row | undefined, db: P4TestDb): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (k === 'companyId_userId') {
      if (row.companyId !== cond.companyId || row.userId !== cond.userId) return false;
      continue;
    }
    if (k === 'tournamentId_userId') {
      if (row.tournamentId !== cond.tournamentId || row.userId !== cond.userId) return false;
      continue;
    }
    if (k === 'company' && row.companyId) {
      const comp = db.companies.get(row.companyId);
      if (!comp || !matchWhere(comp, cond, db)) return false;
      continue;
    }
    const val = row[k];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('not' in cond && val === cond.not) return false;
      if ('gte' in cond && !(val instanceof Date && val.getTime() >= cond.gte.getTime())) return false;
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

class P4TestDb {
  companies = new Map<string, Row>();
  users = new Map<string, Row>();
  memberships = new Map<string, Row>();
  games = new Map<string, Row>();
  gameRooms = new Map<string, Row>();
  gameParticipants = new Map<string, Row>();
  tournaments = new Map<string, Row>();
  tournamentParticipants = new Map<string, Row>();

  private hydrate(table: string, row: Row, spec: any): Row {
    const out = clone(row);
    const inc = spec?.include;
    const sel = spec?.select;
    if (inc?.company && row.companyId) out.company = clone(this.companies.get(row.companyId) ?? null);
    if (inc?.user && row.userId) out.user = clone(this.users.get(row.userId) ?? null);
    if (inc?.winner && row.winnerUserId) out.winner = clone(this.users.get(row.winnerUserId) ?? null);
    if (table === 'gameRooms' && (inc?.participants || sel?.participants)) {
      const pSpec = inc?.participants ?? sel?.participants;
      out.participants = Array.from(this.gameParticipants.values())
        .filter((p) => p.roomId === row.id)
        .map((p) => this.hydrate('gameParticipants', p, pSpec));
    }
    if (table === 'tournaments' && inc?.participants) {
      out.participants = Array.from(this.tournamentParticipants.values())
        .filter((p) => p.tournamentId === row.id && matchWhere(p, inc.participants.where, this))
        .map((p) => this.hydrate('tournamentParticipants', p, inc.participants));
    }
    if (table === 'tournaments' && inc?.rooms) {
      out.rooms = Array.from(this.gameRooms.values())
        .filter((r) => r.tournamentId === row.id)
        .map((r) => clone(r));
    }
    if (sel?.user && row.userId) out.user = clone(this.users.get(row.userId) ?? null);
    return out;
  }

  private applyData(existing: Row, data: Row): Row {
    const out: Row = { ...existing };
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && !(v instanceof Date) && 'increment' in v) {
        out[k] = Number(existing[k] ?? 0) + Number((v as any).increment);
      } else {
        out[k] = v;
      }
    }
    out.updatedAt = new Date();
    return out;
  }

  private delegate(name: keyof P4TestDb & string) {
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
        return Array.from(map.values())
          .filter((r) => matchWhere(r, args?.where, self))
          .map((r) => self.hydrate(name, r, args));
      },
      async create(args: any) {
        const now = new Date();
        const row: Row = {
          id: uuid(),
          createdAt: now,
          updatedAt: now,
          registeredAt: now,
          qualificationScore: 0,
          finalScore: 0,
          totalScore: 0,
          rank: null,
          winnerUserId: null,
          groupNumber: null,
          ...args.data,
        };
        map.set(row.id, row);
        return self.hydrate(name, row, args);
      },
      async update(args: any) {
        const hit = Array.from(map.values()).find((r) => matchWhere(r, args.where, self));
        if (!hit) throw new Error(`Not found in ${name}`);
        const updated = self.applyData(hit, args.data);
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
      game: this.delegate('games'),
      gameRoom: this.delegate('gameRooms'),
      gameParticipant: this.delegate('gameParticipants'),
      tournament: this.delegate('tournaments'),
      tournamentParticipant: this.delegate('tournamentParticipants'),
      async $transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
        return fn(client);
      },
    };
    return client as PrismaClient;
  }
}

describe('Phase 4: Leaderboards & Tournaments', () => {
  let db: P4TestDb;
  let prisma: PrismaClient;
  let tournamentsService: TournamentsService;
  let server: http.Server;
  let baseUrl: string;

  let companyAId: string;
  let companyBId: string;
  let gameId: string;
  let adminAToken: string;
  let empA1Token: string;
  let empA2Token: string;
  let empA3Token: string;
  let adminBToken: string;

  let empA1Id: string;
  let empA2Id: string;
  let empA3Id: string;

  function addUser(name: string, companyId: string, role: 'COMPANY_ADMIN' | 'EMPLOYEE') {
    const id = uuid();
    const mId = uuid();
    db.users.set(id, {
      id,
      email: `${name.toLowerCase()}@test.local`,
      displayName: name,
      avatarColor: '#4F46E5',
      avatarUrl: null,
      status: 'ACTIVE',
      platformRole: 'USER',
    });
    db.memberships.set(mId, {
      id: mId,
      companyId,
      userId: id,
      role,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    const token = signAccessToken({
      userId: id,
      email: `${name.toLowerCase()}@test.local`,
      platformRole: 'USER',
      activeCompanyId: companyId,
    });
    return { id, mId, token };
  }

  before(async () => {
    db = new P4TestDb();
    prisma = db.asPrisma();

    companyAId = uuid();
    companyBId = uuid();
    gameId = uuid();

    db.companies.set(companyAId, { id: companyAId, name: 'Acme', slug: 'acme', status: 'ACTIVE' });
    db.companies.set(companyBId, { id: companyBId, name: 'Beta', slug: 'beta', status: 'ACTIVE' });
    db.games.set(gameId, { id: gameId, slug: 'doodle-clash', name: 'Doodle Clash', isActive: true });

    const adminA = addUser('AdminA', companyAId, 'COMPANY_ADMIN');
    const a1 = addUser('Alice', companyAId, 'EMPLOYEE');
    const a2 = addUser('Arjun', companyAId, 'EMPLOYEE');
    const a3 = addUser('Ananya', companyAId, 'EMPLOYEE');
    const adminB = addUser('AdminB', companyBId, 'COMPANY_ADMIN');

    adminAToken = adminA.token;
    empA1Token = a1.token;
    empA2Token = a2.token;
    empA3Token = a3.token;
    adminBToken = adminB.token;
    empA1Id = a1.id;
    empA2Id = a2.id;
    empA3Id = a3.id;

    // Seed completed rooms for Company A across timeframes + Company B room for isolation
    const rOld = uuid();
    const rRecent = uuid();
    const rBeta = uuid();
    const now = new Date();
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 86_400_000);

    db.gameRooms.set(rOld, { id: rOld, companyId: companyAId, gameId, status: 'COMPLETED', endedAt: sixtyDaysAgo });
    db.gameRooms.set(rRecent, { id: rRecent, companyId: companyAId, gameId, status: 'COMPLETED', endedAt: now });
    db.gameRooms.set(rBeta, { id: rBeta, companyId: companyBId, gameId, status: 'COMPLETED', endedAt: now });

    // Old game: Alice 1000, Arjun 500
    db.gameParticipants.set(uuid(), { id: uuid(), roomId: rOld, userId: a1.id, totalScore: 1000, correctGuesses: 2 });
    db.gameParticipants.set(uuid(), { id: uuid(), roomId: rOld, userId: a2.id, totalScore: 500, correctGuesses: 1 });
    // Recent game: Arjun 800, Ananya 800 (TIE!), Alice 300
    db.gameParticipants.set(uuid(), { id: uuid(), roomId: rRecent, userId: a2.id, totalScore: 800, correctGuesses: 2 });
    db.gameParticipants.set(uuid(), { id: uuid(), roomId: rRecent, userId: a3.id, totalScore: 800, correctGuesses: 2 });
    db.gameParticipants.set(uuid(), { id: uuid(), roomId: rRecent, userId: a1.id, totalScore: 300, correctGuesses: 1 });
    // Company B game: AdminB 9999 (must NEVER appear in Company A leaderboard!)
    db.gameParticipants.set(uuid(), { id: uuid(), roomId: rBeta, userId: adminB.id, totalScore: 9999, correctGuesses: 10 });

    const authGuard = createAuthenticateMiddleware(prisma);
    const tenantGuard = createRequireActiveCompany(prisma);
    tournamentsService = new TournamentsService(prisma);
    const manager = new GameManager(prisma);

    const app = createApp({
      leaderboard: createLeaderboardRouter({
        service: new LeaderboardService(prisma),
        authenticate: authGuard,
        requireActiveCompany: tenantGuard,
      }),
      tournaments: createTournamentsRouter({
        service: tournamentsService,
        manager,
        db: prisma,
        authenticate: authGuard,
        requireActiveCompany: tenantGuard,
      }),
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
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });
    return { status: res.status, json: (await res.json()) as any };
  }

  it('computes all-time and period-filtered leaderboards with ties & cross-company isolation', async () => {
    const allRes = await req('/leaderboard?period=all', empA1Token);
    assert.equal(allRes.status, 200);
    const entries = allRes.json.data.entries;
    assert.equal(entries.length, 3); // AdminB (9999) strictly isolated!
    assert.equal(entries[0].userId, empA1Id);
    assert.equal(entries[0].totalPoints, 1300);
    assert.equal(entries[0].gamesPlayed, 2);
    assert.equal(entries[0].gamesWon, 1);
    assert.equal(entries[0].averagePointsPerGame, 650);
    assert.equal(entries[1].userId, empA2Id);
    assert.equal(entries[1].totalPoints, 1300);
    assert.equal(entries[1].gamesWon, 1);
    // Exact tie on totalPoints, wins, and correctGuesses -> same rank #1!
    assert.equal(entries[0].rank, 1);
    assert.equal(entries[1].rank, 1);
    assert.equal(entries[2].rank, 3);

    // Current week/month excludes the 60-day-old game -> Ananya & Arjun tie at 800 (#1)
    const weekRes = await req('/leaderboard?period=week', empA1Token);
    assert.equal(weekRes.status, 200);
    assert.equal(weekRes.json.data.entries[0].totalPoints, 800);
    assert.equal(weekRes.json.data.entries[0].rank, 1);
    assert.equal(weekRes.json.data.entries[1].totalPoints, 800);
    assert.equal(weekRes.json.data.entries[1].rank, 1);
    assert.equal(weekRes.json.data.entries[2].totalPoints, 300);
    assert.equal(weekRes.json.data.entries[2].rank, 3);

    // Company B sees only itself
    const betaRes = await req('/leaderboard?period=all', adminBToken);
    assert.equal(betaRes.status, 200);
    assert.equal(betaRes.json.data.entries.length, 1);
    assert.equal(betaRes.json.data.entries[0].totalPoints, 9999);
  });

  it('runs complete tournament lifecycle with RBAC, limits, isolation, server scoring & winner', async () => {
    // Employee CANNOT create a tournament
    const empCreate = await req('/tournaments', empA1Token, {
      method: 'POST',
      body: JSON.stringify({ name: 'Unauthorized Cup', maxParticipants: 3 }),
    });
    assert.equal(empCreate.status, 403);

    // Admin creates tournament with max 3 participants
    const createRes = await req('/tournaments', adminAToken, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Acme Sketch Cup',
        description: 'Official championship',
        maxParticipants: 3,
      }),
    });
    assert.equal(createRes.status, 201);
    const tid = createRes.json.data.tournament.id;

    // Cross-company access strictly returns 404
    const crossGet = await req(`/tournaments/${tid}`, adminBToken);
    assert.equal(crossGet.status, 404);
    const crossReg = await req(`/tournaments/${tid}/register`, adminBToken, { method: 'POST' });
    assert.equal(crossReg.status, 404);

    // 3 employees register successfully
    assert.equal((await req(`/tournaments/${tid}/register`, empA1Token, { method: 'POST' })).status, 200);
    // Duplicate registration rejected
    const dup = await req(`/tournaments/${tid}/register`, empA1Token, { method: 'POST' });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.error.code, 'ALREADY_REGISTERED');

    assert.equal((await req(`/tournaments/${tid}/register`, empA2Token, { method: 'POST' })).status, 200);
    assert.equal((await req(`/tournaments/${tid}/register`, empA3Token, { method: 'POST' })).status, 200);

    // 4th player rejected (max 3)
    const full = await req(`/tournaments/${tid}/register`, adminAToken, { method: 'POST' });
    assert.equal(full.status, 409);
    assert.equal(full.json.error.code, 'TOURNAMENT_FULL');

    // Admin starts tournament -> groups players & sets IN_PROGRESS
    const startRes = await req(`/tournaments/${tid}/start`, adminAToken, { method: 'POST' });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.data.tournament.status, 'IN_PROGRESS');
    assert.equal(startRes.json.data.tournament.participants[0].groupNumber, 1);

    // Admin creates linked tournament match room
    const roomRes = await req(`/tournaments/${tid}/rooms`, adminAToken, {
      method: 'POST',
      body: JSON.stringify({ maxPlayers: 6 }),
    });
    assert.equal(roomRes.status, 201);
    assert.equal(roomRes.json.data.room.mode, 'TOURNAMENT');

    // Server-side authoritative result recording (never exposed via public REST)
    await tournamentsService.recordGameResult({
      companyId: companyAId,
      tournamentId: tid,
      leaderboard: [
        { rank: 1, userId: empA2Id, displayName: 'Arjun', avatarColor: '#4F46E5', avatarUrl: null, totalScore: 1500, correctGuesses: 3 },
        { rank: 2, userId: empA1Id, displayName: 'Alice', avatarColor: '#4F46E5', avatarUrl: null, totalScore: 900, correctGuesses: 2 },
        { rank: 3, userId: empA3Id, displayName: 'Ananya', avatarColor: '#4F46E5', avatarUrl: null, totalScore: 400, correctGuesses: 1 },
      ],
    });

    // Employee CANNOT complete or cancel tournament
    assert.equal((await req(`/tournaments/${tid}/complete`, empA1Token, { method: 'POST' })).status, 403);
    assert.equal((await req(`/tournaments/${tid}/cancel`, empA1Token, { method: 'POST' })).status, 403);

    // Admin completes tournament -> Arjun crowned WINNER!
    const done = await req(`/tournaments/${tid}/complete`, adminAToken, { method: 'POST' });
    assert.equal(done.status, 200);
    assert.equal(done.json.data.tournament.status, 'COMPLETED');
    assert.equal(done.json.data.tournament.winnerUserId, empA2Id);
    assert.equal(done.json.data.tournament.leaderboard[0].status, 'WINNER');
  });

  it('allows admin to cancel a tournament and blocks further registration', async () => {
    const c = await req('/tournaments', adminAToken, {
      method: 'POST',
      body: JSON.stringify({ name: 'Cancelled Cup', maxParticipants: 8 }),
    });
    const tid = c.json.data.tournament.id;
    const cancel = await req(`/tournaments/${tid}/cancel`, adminAToken, { method: 'POST' });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.json.data.tournament.status, 'CANCELLED');

    const regAfter = await req(`/tournaments/${tid}/register`, empA1Token, { method: 'POST' });
    assert.equal(regAfter.status, 409);
  });
});

