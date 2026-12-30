import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { io as ioClient, type Socket } from 'socket.io-client';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-12345';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-67890';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAME_SITE = 'lax';
process.env.FRONTEND_URL = 'http://localhost:5173';

const { createApp } = await import('../src/app.js');
const { DEFAULT_GAME_CONFIG, generateWordHint, normalizeGuess } = await import('../src/game-engine/config.js');
const { GameManager } = await import('../src/game-engine/game-manager.js');
const { ScoringService } = await import('../src/game-engine/scoring.service.js');
const { createAuthenticateMiddleware } = await import('../src/middleware/authenticate.js');
const { createRequireActiveCompany } = await import('../src/middleware/tenant.js');
const { createRoomsRouter } = await import('../src/modules/rooms/rooms.routes.js');
const { attachRealtimeServer } = await import('../src/realtime/socket.js');
const { signAccessToken } = await import('../src/utils/jwt.js');

type Row = Record<string, any>;
const uuid = () => crypto.randomUUID();
const clone = <T>(v: T): T => (v === null || v === undefined ? v : structuredClone(v));

function matchWhere(row: Row, where: Row | undefined, db: GameTestDb): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (k === 'companyId_userId') {
      if (row.companyId !== cond.companyId || row.userId !== cond.userId) return false;
      continue;
    }
    if (k === 'roomId_userId') {
      if (row.roomId !== cond.roomId || row.userId !== cond.userId) return false;
      continue;
    }
    if (k === 'roundId_userId_reason') {
      if (
        row.roundId !== cond.roundId ||
        row.userId !== cond.userId ||
        row.reason !== cond.reason
      ) {
        return false;
      }
      continue;
    }
    if (k === 'company' && row.companyId) {
      const comp = db.companies.get(row.companyId);
      if (!comp || !matchWhere(comp, cond, db)) return false;
      continue;
    }
    if (row[k] !== cond) return false;
  }
  return true;
}

class GameTestDb {
  companies = new Map<string, Row>();
  users = new Map<string, Row>();
  memberships = new Map<string, Row>();
  games = new Map<string, Row>();
  gameWords = new Map<string, Row>();
  gameRooms = new Map<string, Row>();
  gameParticipants = new Map<string, Row>();
  gameRounds = new Map<string, Row>();
  gameScores = new Map<string, Row>();

  private hydrate(table: string, row: Row, spec: any): Row {
    const out = clone(row);
    if (spec?.include?.company && row.companyId) {
      out.company = clone(this.companies.get(row.companyId) ?? null);
    }
    if (spec?.include?.game && row.gameId) {
      out.game = clone(this.games.get(row.gameId) ?? null);
    }
    if (spec?.include?.user && row.userId) {
      out.user = clone(this.users.get(row.userId) ?? null);
    }
    if (table === 'gameRooms' && spec?.include?.participants) {
      out.participants = Array.from(this.gameParticipants.values())
        .filter((p) => p.roomId === row.id)
        .map((p) => this.hydrate('gameParticipants', p, spec.include.participants));
    }
    return out;
  }

  private applyData(existing: Row, data: Row): Row {
    const updated: Row = { ...existing };
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && !(v instanceof Date) && 'increment' in v) {
        updated[k] = Number(existing[k] ?? 0) + Number((v as any).increment);
      } else {
        updated[k] = v;
      }
    }
    updated.updatedAt = new Date();
    return updated;
  }

  private delegate(name: keyof GameTestDb & string) {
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
          .filter((r) => matchWhere(r, args.where, self))
          .map((r) => self.hydrate(name, r, args));
      },
      async create(args: any) {
        if (name === 'gameScores') {
          const dup = Array.from(map.values()).find(
            (r) =>
              r.roundId === args.data.roundId &&
              r.userId === args.data.userId &&
              r.reason === args.data.reason,
          );
          if (dup) {
            const err: any = new Error('Unique constraint failed');
            err.code = 'P2002';
            throw err;
          }
        }
        const now = new Date();
        const row: Row = {
          id: uuid(),
          createdAt: now,
          updatedAt: now,
          totalScore: 0,
          correctGuesses: 0,
          correctGuesserCount: 0,
          hasDrawn: false,
          drawOrder: null,
          ...args.data,
        };
        map.set(row.id, row);
        return self.hydrate(name, row, args);
      },
      async update(args: any) {
        const existing = Array.from(map.values()).find((r) => matchWhere(r, args.where, self));
        if (!existing) throw new Error(`Not found in ${name}`);
        const updated = self.applyData(existing, args.data);
        map.set(existing.id, updated);
        return self.hydrate(name, updated, args);
      },
      async updateMany(args: any) {
        let count = 0;
        for (const [id, row] of map.entries()) {
          if (matchWhere(row, args.where, self)) {
            map.set(id, self.applyData(row, args.data));
            count++;
          }
        }
        return { count };
      },
    };
  }

  asPrisma(): PrismaClient {
    const client: any = {
      company: this.delegate('companies'),
      user: this.delegate('users'),
      membership: this.delegate('memberships'),
      game: this.delegate('games'),
      gameWord: this.delegate('gameWords'),
      gameRoom: this.delegate('gameRooms'),
      gameParticipant: this.delegate('gameParticipants'),
      gameRound: this.delegate('gameRounds'),
      gameScore: this.delegate('gameScores'),
      async $transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
        return fn(client);
      },
    };
    return client as PrismaClient;
  }
}

function connectSocket(url: string, token: string, companyId?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(url, {
      transports: ['websocket'],
      autoConnect: true,
      reconnection: false,
      auth: { token, ...(companyId ? { companyId } : {}) },
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connect timeout'));
    }, 4000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function emitAck<T = any>(socket: Socket, event: string, payload: unknown): Promise<{ ok: boolean; data?: T; error?: { code: string; message: string } }> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: any) => resolve(res));
  });
}

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 4000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`Timeout waiting for event "${event}"`));
    }, timeoutMs);
    const listener = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, listener);
        resolve(data);
      }
    };
    socket.on(event, listener);
  });
}

describe('Phase 3: Scoring unit checks & game helpers', () => {
  const scoring = new ScoringService();

  it('calculates correct guess score and drawer reward accurately', () => {
    assert.equal(scoring.calculateCorrectGuessScore(40, DEFAULT_GAME_CONFIG), 900);
    assert.equal(scoring.calculateCorrectGuessScore(0, DEFAULT_GAME_CONFIG), 500);
    assert.equal(scoring.calculateCorrectGuessScore(-5, DEFAULT_GAME_CONFIG), 500);
    assert.equal(scoring.calculateDrawerReward(0, DEFAULT_GAME_CONFIG), 0);
    assert.equal(scoring.calculateDrawerReward(3, DEFAULT_GAME_CONFIG), 300);
  });

  it('normalizes guesses and generates masked hints', () => {
    assert.equal(normalizeGuess('  Coffee   Mug  '), 'coffee mug');
    assert.equal(generateWordHint('cat'), '_ _ _');
    assert.equal(generateWordHint('ice cream'), '_ _ _    _ _ _ _ _');
  });
});

describe('Phase 3: Real-Time Multiplayer Game Engine & Socket.IO Integration', () => {
  let db: GameTestDb;
  let prisma: PrismaClient;
  let manager: GameManager;
  let httpServer: http.Server;
  let io: ReturnType<typeof attachRealtimeServer>;
  let wsUrl: string;
  let apiUrl: string;

  let companyAId: string;
  let companyBId: string;

  interface TestUser {
    id: string;
    name: string;
    companyId: string;
    token: string;
  }

  const users: Record<string, TestUser> = {};

  function seedUser(key: string, name: string, companyId: string) {
    const id = uuid();
    const membershipId = uuid();
    db.users.set(id, {
      id,
      email: `${key}@test.local`,
      displayName: name,
      avatarColor: '#4F46E5',
      avatarUrl: null,
      status: 'ACTIVE',
      platformRole: 'USER',
    });
    db.memberships.set(membershipId, {
      id: membershipId,
      companyId,
      userId: id,
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    const token = signAccessToken({
      userId: id,
      email: `${key}@test.local`,
      platformRole: 'USER',
      activeCompanyId: companyId,
    });
    users[key] = { id, name, companyId, token };
  }

  before(async () => {
    db = new GameTestDb();
    prisma = db.asPrisma();

    companyAId = uuid();
    companyBId = uuid();
    db.companies.set(companyAId, { id: companyAId, name: 'Acme', slug: 'acme', status: 'ACTIVE' });
    db.companies.set(companyBId, { id: companyBId, name: 'Beta', slug: 'beta', status: 'ACTIVE' });

    const gameId = uuid();
    db.games.set(gameId, {
      id: gameId,
      slug: 'doodle-clash',
      name: 'Doodle Clash',
      minPlayers: 3,
      maxPlayers: 8,
      roundDurationSeconds: 60,
      wordChoicesCount: 3,
      isActive: true,
      config: {
        baseGuessScore: 500,
        timeBonusPerSecond: 10,
        drawerRewardPerCorrectGuess: 100,
      },
    });

    for (const word of ['laptop', 'rocket', 'pizza', 'penguin', 'guitar', 'umbrella', 'castle', 'donut', 'rainbow']) {
      const wid = uuid();
      db.gameWords.set(wid, { id: wid, gameId, word, category: 'Test', difficulty: 'EASY', isActive: true });
    }

    for (let i = 1; i <= 9; i++) {
      seedUser(`a${i}`, `Alice ${i}`, companyAId);
    }
    seedUser('b1', 'Bob Outsider', companyBId);

    manager = new GameManager(prisma, {
      configOverrides: {
        roundDurationSeconds: 2,
        wordSelectionTimeoutSeconds: 10,
        roundTransitionSeconds: 1,
        disconnectGraceSeconds: 5,
        drawerDisconnectGraceSeconds: 5,
        finishedRoomRetentionSeconds: 60,
      },
    });

    const authGuard = createAuthenticateMiddleware(prisma);
    const tenantGuard = createRequireActiveCompany(prisma);
    const app = createApp({
      rooms: createRoomsRouter({
        db: prisma,
        manager,
        authenticate: authGuard,
        requireActiveCompany: tenantGuard,
      }),
    });

    httpServer = http.createServer(app);
    io = attachRealtimeServer(httpServer, { db: prisma, manager, corsOrigins: ['*'] });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        assert.ok(addr && typeof addr === 'object');
        wsUrl = `http://127.0.0.1:${addr.port}`;
        apiUrl = `${wsUrl}/api/v1`;
        resolve();
      });
    });
  });

  after(async () => {
    manager.shutdown();
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  async function createRoomRest(ownerToken: string, name: string, maxPlayers = 8, roundDurationSeconds = 60) {
    const res = await fetch(`${apiUrl}/rooms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ name, maxPlayers, roundDurationSeconds }),
    });
    const json = (await res.json()) as any;
    return { status: res.status, json };
  }

  it('rejects unauthenticated Socket.IO connections', async () => {
    await assert.rejects(() => connectSocket(wsUrl, ''), /AUTH_TOKEN_MISSING|UNAUTHORIZED/);
  });

  it('enforces max 8 players per room and blocks cross-company access', async () => {
    const created = await createRoomRest(users.a1!.token, 'Full Room Test', 8);
    assert.equal(created.status, 201);
    const roomCode = created.json.data.room.code;

    // Cross-company REST lookup must return 404 (no existence leak)
    const crossRest = await fetch(`${apiUrl}/rooms/by-code/${roomCode}`, {
      headers: { Authorization: `Bearer ${users.b1!.token}` },
    });
    assert.equal(crossRest.status, 404);

    // Cross-company Socket.IO join must be rejected
    const bSocket = await connectSocket(wsUrl, users.b1!.token);
    const crossJoin = await emitAck(bSocket, 'room:join', { roomCode });
    assert.equal(crossJoin.ok, false);
    assert.equal(crossJoin.error?.code, 'ROOM_NOT_FOUND');
    bSocket.disconnect();

    // Join 8 valid players from Company A
    const sockets: Socket[] = [];
    for (let i = 1; i <= 8; i++) {
      const s = await connectSocket(wsUrl, users[`a${i}`]!.token);
      sockets.push(s);
      const res = await emitAck(s, 'room:join', { roomCode });
      assert.equal(res.ok, true, `Player a${i} should join`);
    }

    // 9th player must be rejected with ROOM_FULL
    const s9 = await connectSocket(wsUrl, users.a9!.token);
    const res9 = await emitAck(s9, 'room:join', { roomCode });
    assert.equal(res9.ok, false);
    assert.equal(res9.error?.code, 'ROOM_FULL');
    s9.disconnect();

    for (const s of sockets) s.disconnect();
  });

  it('plays a complete 3-player game end-to-end with drawing sync, secret isolation, scoring, reconnect & final leaderboard', async () => {
    const created = await createRoomRest(users.a1!.token, 'Live Match', 8, 30);
    assert.equal(created.status, 201);
    const roomId = created.json.data.room.roomId;
    const roomCode = created.json.data.room.code;

    const s1 = await connectSocket(wsUrl, users.a1!.token);
    const s2 = await connectSocket(wsUrl, users.a2!.token);
    const s3 = await connectSocket(wsUrl, users.a3!.token);

    const socketByUserId = new Map<string, Socket>([
      [users.a1!.id, s1],
      [users.a2!.id, s2],
      [users.a3!.id, s3],
    ]);

    // Join player 1 & 2, verify start fails with fewer than 3 players
    await emitAck(s1, 'room:join', { roomCode });
    await emitAck(s2, 'room:join', { roomCode });
    const tooFew = await emitAck(s1, 'game:start', { roomId });
    assert.equal(tooFew.ok, false);
    assert.equal(tooFew.error?.code, 'NOT_ENOUGH_PLAYERS');

    // Join player 3 and verify duplicate join reconnects without duplicating participant count
    const j3 = await emitAck(s3, 'room:join', { roomCode });
    assert.equal(j3.data!.room.players.length, 3);
    const s3ReconnectSame = await emitAck(s3, 'room:join', { roomCode });
    assert.equal(s3ReconnectSame.data!.room.players.length, 3);

    // Non-host cannot start
    const nonHostStart = await emitAck(s2, 'game:start', { roomId });
    assert.equal(nonHostStart.ok, false);
    assert.equal(nonHostStart.error?.code, 'HOST_ONLY');

    // Start game and capture round:started for all 3 players
    const r1Promises = [
      waitForEvent<any>(s1, 'round:started'),
      waitForEvent<any>(s2, 'round:started'),
      waitForEvent<any>(s3, 'round:started'),
    ];
    const started = await emitAck(s1, 'game:start', { roomId });
    assert.equal(started.ok, true);
    const r1Events = await Promise.all(r1Promises);

    // Verify ONLY the active drawer receives the 3 word options
    const drawerUserId: string = r1Events[0].round.drawerUserId;
    const roundId: string = r1Events[0].round.roundId;
    let drawerWordOptions: string[] = [];
    for (const [uid, sock] of socketByUserId.entries()) {
      const idx = [users.a1!.id, users.a2!.id, users.a3!.id].indexOf(uid);
      const ev = r1Events[idx];
      if (uid === drawerUserId) {
        assert.equal(ev.drawerWordOptions?.length, 3);
        drawerWordOptions = ev.drawerWordOptions;
      } else {
        assert.equal(ev.drawerWordOptions, undefined, 'Non-drawer must NOT receive word options');
        assert.equal(ev.drawerSecretWord, undefined, 'Non-drawer must NOT receive secret word');
      }
      void sock;
    }

    const drawerSocket = socketByUserId.get(drawerUserId)!;
    const guesserIds = Array.from(socketByUserId.keys()).filter((id) => id !== drawerUserId);
    const g1Socket = socketByUserId.get(guesserIds[0]!)!;
    const g2Socket = socketByUserId.get(guesserIds[1]!)!;
    const chosenWord = drawerWordOptions[0]!;

    // Drawer selects secret word -> drawing phase begins
    const drawPhasePromises = [
      waitForEvent<any>(s1, 'round:started'),
      waitForEvent<any>(s2, 'round:started'),
      waitForEvent<any>(s3, 'round:started'),
    ];
    const pickAck = await emitAck(drawerSocket, 'word:select', { roomId, roundId, word: chosenWord });
    assert.equal(pickAck.ok, true);
    const drawPhaseEvents = await Promise.all(drawPhasePromises);
    for (const [idx, uid] of [users.a1!.id, users.a2!.id, users.a3!.id].entries()) {
      if (uid === drawerUserId) {
        assert.equal(drawPhaseEvents[idx].drawerSecretWord, chosenWord);
      } else {
        assert.equal(drawPhaseEvents[idx].drawerSecretWord, undefined);
      }
    }

    // Non-drawer CANNOT draw
    const badDraw = await emitAck(g1Socket, 'draw:stroke', {
      roomId,
      roundId,
      strokeId: 'bad-1',
      start: { x: 0.1, y: 0.1 },
      end: { x: 0.5, y: 0.5 },
      color: '#0F172A',
      width: 4,
      action: 'stroke',
    });
    assert.equal(badDraw.ok, false);
    assert.equal(badDraw.error?.code, 'NOT_DRAWER');

    // Invalid stroke payload rejected (out-of-bounds coordinates)
    const invalidStroke = await emitAck(drawerSocket, 'draw:stroke', {
      roomId,
      roundId,
      strokeId: 'bad-2',
      start: { x: 5.5, y: -1 },
      end: { x: 0.5, y: 0.5 },
      color: '#0F172A',
      width: 4,
      action: 'stroke',
    });
    assert.equal(invalidStroke.ok, false);
    assert.equal(invalidStroke.error?.code, 'VALIDATION_ERROR');

    // Valid drawing stroke broadcasts in real time to guessers
    const validStroke = {
      roomId,
      roundId,
      strokeId: 's-valid-1',
      start: { x: 0.2, y: 0.2 },
      end: { x: 0.8, y: 0.7 },
      color: '#EF4444',
      width: 6,
      action: 'stroke' as const,
    };
    const strokeReceived = waitForEvent<any>(g1Socket, 'draw:stroke');
    const drawAck = await emitAck(drawerSocket, 'draw:stroke', validStroke);
    assert.equal(drawAck.ok, true);
    const rxStroke = await strokeReceived;
    assert.equal(rxStroke.strokeId, 's-valid-1');
    assert.equal(rxStroke.color, '#EF4444');

    // Reconnection test: guesser 2 opens a NEW socket without disconnecting the old one first -> old socket becomes stale!
    const g2UserKey = Object.keys(users).find((k) => users[k]!.id === guesserIds[1])!;
    const g2Reconnected = await connectSocket(wsUrl, users[g2UserKey]!.token);
    const rejoin = await emitAck<any>(g2Reconnected, 'room:join', { roomCode });
    assert.equal(rejoin.ok, true);
    assert.equal(rejoin.data!.strokes.length, 1);
    assert.equal(rejoin.data!.strokes[0].strokeId, 's-valid-1');
    assert.ok(rejoin.data!.room.currentRound.remainingMs > 0);
    // Old socket must be rejected as STALE_SOCKET
    const staleGuess = await emitAck(g2Socket, 'guess:submit', { roomId, roundId, guess: chosenWord });
    assert.equal(staleGuess.ok, false);
    assert.equal(staleGuess.error?.code, 'STALE_SOCKET');
    g2Socket.disconnect();
    socketByUserId.set(guesserIds[1]!, g2Reconnected);

    // Drawer CANNOT guess
    const drawerGuess = await emitAck(drawerSocket, 'guess:submit', { roomId, roundId, guess: chosenWord });
    assert.equal(drawerGuess.ok, false);
    assert.equal(drawerGuess.error?.code, 'DRAWER_CANNOT_GUESS');

    // Incorrect guess feedback
    const wrongEv = waitForEvent<any>(g1Socket, 'guess:incorrect');
    const wrongAck = await emitAck(g1Socket, 'guess:submit', { roomId, roundId, guess: 'totally wrong' });
    assert.equal(wrongAck.ok, true);
    assert.equal(wrongAck.data?.correct, false);
    await wrongEv;

    // Correct guess (with messy whitespace & casing)
    const g1Correct = await emitAck(g1Socket, 'guess:submit', {
      roomId,
      roundId,
      guess: `  ${chosenWord.toUpperCase()}  `,
    });
    assert.equal(g1Correct.ok, true);
    assert.equal(g1Correct.data?.correct, true);
    assert.ok((g1Correct.data?.pointsAwarded ?? 0) >= 500);

    // Duplicate scoring prevented
    const g1Dup = await emitAck(g1Socket, 'guess:submit', { roomId, roundId, guess: chosenWord });
    assert.equal(g1Dup.ok, true);
    assert.equal(g1Dup.data?.correct, false);
    assert.equal(g1Dup.data?.alreadyGuessed, true);

    // Second guesser guesses correctly -> triggers ALL_GUESSED round end & +200 drawer reward!
    const round1EndedPromise = waitForEvent<any>(drawerSocket, 'round:ended');
    const g2Correct = await emitAck(g2Reconnected, 'guess:submit', { roomId, roundId, guess: chosenWord });
    assert.equal(g2Correct.ok, true);
    assert.equal(g2Correct.data?.correct, true);

    const round1Ended = await round1EndedPromise;
    assert.equal(round1Ended.reason, 'ALL_GUESSED');
    assert.equal(round1Ended.secretWord, chosenWord);
    assert.equal(round1Ended.correctGuesserCount, 2);
    assert.equal(round1Ended.drawerReward, 200);

    // Always use active host socket (in case a1 was randomly chosen as g2 and reconnected!)
    const activeHostSock = () => socketByUserId.get(users.a1!.id)!;

    // Play Round 2: verify every player draws before repeating
    const r2Wait = waitForEvent<any>(activeHostSock(), 'round:started', (ev) => ev.round.roundNumber === 2 && ev.round.status === 'SELECTING_WORD');
    const adv2 = await emitAck(activeHostSock(), 'game:next-round', { roomId });
    assert.equal(adv2.ok, true);
    const r2 = await r2Wait;
    assert.equal(r2.round.roundNumber, 2);
    const r2DrawerId = r2.round.drawerUserId;
    assert.notEqual(r2DrawerId, drawerUserId, 'Every player should draw before repeating');
    const r2DrawerSock = socketByUserId.get(r2DrawerId)!;
    const r2DrawStart = waitForEvent<any>(r2DrawerSock, 'round:started', (ev) => ev.round.roundNumber === 2 && ev.round.status === 'DRAWING');
    await emitAck(r2DrawerSock, 'word:select', {
      roomId,
      roundId: r2.round.roundId,
      word: (await emitAck<any>(r2DrawerSock, 'room:join', { roomCode })).data.drawerWordOptions[0],
    });
    const r2Secret = (await r2DrawStart).drawerSecretWord as string;
    assert.ok(r2Secret, 'Expected r2Secret for drawer');
    const r2Guessers = Array.from(socketByUserId.entries()).filter(([uid]) => uid !== r2DrawerId);
    const r2EndWait = waitForEvent<any>(activeHostSock(), 'round:ended', (ev) => ev.roundNumber === 2);
    const r2Guess1 = await emitAck(r2Guessers[0]![1], 'guess:submit', { roomId, roundId: r2.round.roundId, guess: r2Secret });
    const r2Guess2 = await emitAck(r2Guessers[1]![1], 'guess:submit', { roomId, roundId: r2.round.roundId, guess: r2Secret });
    assert.equal(r2Guess1.ok, true, `r2Guess1 failed: ${JSON.stringify(r2Guess1)}`);
    assert.equal(r2Guess1.data?.correct, true, `r2Guess1 not correct: ${JSON.stringify(r2Guess1)}`);
    assert.equal(r2Guess2.ok, true, `r2Guess2 failed: ${JSON.stringify(r2Guess2)}`);
    assert.equal(r2Guess2.data?.correct, true, `r2Guess2 not correct: ${JSON.stringify(r2Guess2)}`);
    await r2EndWait;

    // Round 3 (final drawer) -> finishes game & emits game:ended with final leaderboard!
    const r3Wait = waitForEvent<any>(activeHostSock(), 'round:started', (ev) => ev.round.roundNumber === 3 && ev.round.status === 'SELECTING_WORD');
    const adv3 = await emitAck(activeHostSock(), 'game:next-round', { roomId });
    assert.equal(adv3.ok, true);
    const r3 = await r3Wait;
    assert.equal(r3.round.roundNumber, 3);
    assert.ok(r3.round.drawerUserId !== drawerUserId && r3.round.drawerUserId !== r2DrawerId);
    const r3DrawerSock = socketByUserId.get(r3.round.drawerUserId)!;
    const r3JoinOpts = (await emitAck<any>(r3DrawerSock, 'room:join', { roomCode })).data.drawerWordOptions as string[];
    const r3DrawStart = waitForEvent<any>(r3DrawerSock, 'round:started', (ev) => ev.round.roundNumber === 3 && ev.round.status === 'DRAWING');
    await emitAck(r3DrawerSock, 'word:select', { roomId, roundId: r3.round.roundId, word: r3JoinOpts[0] });
    const r3Secret = (await r3DrawStart).drawerSecretWord as string;
    assert.ok(r3Secret, 'Expected r3Secret for drawer');
    const r3Guessers = Array.from(socketByUserId.entries()).filter(([uid]) => uid !== r3.round.drawerUserId);
    const r3EndWait = waitForEvent<any>(activeHostSock(), 'round:ended', (ev) => ev.roundNumber === 3);
    const r3Guess1 = await emitAck(r3Guessers[0]![1], 'guess:submit', { roomId, roundId: r3.round.roundId, guess: r3Secret });
    const r3Guess2 = await emitAck(r3Guessers[1]![1], 'guess:submit', { roomId, roundId: r3.round.roundId, guess: r3Secret });
    assert.equal(r3Guess1.ok, true, `r3Guess1 failed: ${JSON.stringify(r3Guess1)}`);
    assert.equal(r3Guess2.ok, true, `r3Guess2 failed: ${JSON.stringify(r3Guess2)}`);
    const r3Ended = await r3EndWait;
    assert.equal(r3Ended.isFinalRound, true);

    const gameEndedWait = waitForEvent<any>(activeHostSock(), 'game:ended');
    await emitAck(activeHostSock(), 'game:next-round', { roomId });
    const gameEnded = await gameEndedWait;
    assert.equal(gameEnded.totalRoundsPlayed, 3);
    assert.equal(gameEnded.leaderboard.length, 3);
    assert.ok(gameEnded.winners.length >= 1);
    assert.ok(gameEnded.leaderboard[0].totalScore >= gameEnded.leaderboard[1].totalScore);

    for (const sock of socketByUserId.values()) sock.disconnect();
  });

  it('expires round via server-authoritative timer and rejects late guesses', async () => {
    // Use GameManager directly with 1s round duration to test exact timer expiration swiftly
    const fastManager = new GameManager(prisma, {
      configOverrides: {
        roundDurationSeconds: 1,
        wordSelectionTimeoutSeconds: 5,
        roundTransitionSeconds: 5,
      },
    });
    const hostPlayer = {
      userId: users.a1!.id,
      companyId: companyAId,
      membershipId: uuid(),
      displayName: 'Host',
      avatarColor: '#4F46E5',
      avatarUrl: null,
    };
    const p2 = { ...hostPlayer, userId: users.a2!.id, membershipId: uuid(), displayName: 'P2' };
    const p3 = { ...hostPlayer, userId: users.a3!.id, membershipId: uuid(), displayName: 'P3' };

    let roundEndedEvent: any = null;
    let roundEndedResolve!: () => void;
    const roundEndedPromise = new Promise<void>((r) => {
      roundEndedResolve = r;
    });

    fastManager.setCallbacks({
      onRoundEnded: (ev) => {
        roundEndedEvent = ev;
        roundEndedResolve();
      },
    });

    const created = await fastManager.createRoom(hostPlayer, { name: 'Timer Test', maxPlayers: 4 });
    // Force 1s round duration for deterministic unit test
    const internalRoom = (fastManager as any).roomsById.get(created.roomId);
    internalRoom.config.roundDurationSeconds = 1;

    await fastManager.joinRoom(hostPlayer, { roomId: created.roomId }, 'sock-1');
    await fastManager.joinRoom(p2, { roomId: created.roomId }, 'sock-2');
    await fastManager.joinRoom(p3, { roomId: created.roomId }, 'sock-3');
    await fastManager.startGame(created.roomId, hostPlayer.userId, 'sock-1');

    const round = internalRoom.currentRound;
    const drawerSock = round.drawerUserId === hostPlayer.userId ? 'sock-1' : round.drawerUserId === p2.userId ? 'sock-2' : 'sock-3';
    const guesserId = [hostPlayer.userId, p2.userId, p3.userId].find((id) => id !== round.drawerUserId)!;
    const guesserSock = guesserId === hostPlayer.userId ? 'sock-1' : guesserId === p2.userId ? 'sock-2' : 'sock-3';
    const chosenWord = round.wordChoices[0].word;

    await fastManager.selectWord(created.roomId, round.drawerUserId, drawerSock, round.roundId, chosenWord);

    // Wait for server timer to expire
    await roundEndedPromise;
    assert.equal(roundEndedEvent.reason, 'TIME_EXPIRED');
    assert.equal(roundEndedEvent.secretWord, chosenWord);

    // Late guess after timer expiry must be rejected
    await assert.rejects(
      () => fastManager.submitGuess(created.roomId, guesserId, guesserSock, round.roundId, chosenWord),
      (err: any) => err.code === 'ROUND_NOT_ACTIVE' || err.code === 'ROUND_EXPIRED',
    );

    fastManager.shutdown();
  });

  it('evicts room cleanly instead of crashing when background timer hits missing DB record (P2025)', async () => {
    const resilientManager = new GameManager(prisma, {
      configOverrides: {
        roundDurationSeconds: 1,
        wordSelectionTimeoutSeconds: 5,
        roundTransitionSeconds: 5,
      },
    });
    const hostPlayer = {
      userId: users.a1!.id,
      companyId: companyAId,
      membershipId: uuid(),
      displayName: 'Host',
      avatarColor: '#4F46E5',
      avatarUrl: null,
    };
    const p2 = { ...hostPlayer, userId: users.a2!.id, membershipId: uuid(), displayName: 'P2' };
    const p3 = { ...hostPlayer, userId: users.a3!.id, membershipId: uuid(), displayName: 'P3' };

    const created = await resilientManager.createRoom(hostPlayer, { name: 'Vanishing Room', maxPlayers: 4 });
    const internalRoom = (resilientManager as any).roomsById.get(created.roomId);
    internalRoom.config.roundDurationSeconds = 1;

    await resilientManager.joinRoom(hostPlayer, { roomId: created.roomId }, 'r-1');
    await resilientManager.joinRoom(p2, { roomId: created.roomId }, 'r-2');
    await resilientManager.joinRoom(p3, { roomId: created.roomId }, 'r-3');
    await resilientManager.startGame(created.roomId, hostPlayer.userId, 'r-1');

    // Simulate out-of-band DB deletion before round timer expires (triggers P2025 on update)
    const round = internalRoom.currentRound;
    const origUpdate = (prisma as any).gameRound.update;
    (prisma as any).gameRound.update = async () => {
      const err: any = new Error('Record not found');
      err.code = 'P2025';
      throw err;
    };

    try {
      const drawerSock = round.drawerUserId === hostPlayer.userId ? 'r-1' : round.drawerUserId === p2.userId ? 'r-2' : 'r-3';
      await assert.rejects(() =>
        resilientManager.selectWord(created.roomId, round.drawerUserId, drawerSock, round.roundId, round.wordChoices[0].word),
      );
      // Force background timer path via runBackgroundTask
      let caught = false;
      (resilientManager as any).runBackgroundTask(internalRoom, 'test-p2025', async () => {
        const err: any = new Error('Record not found');
        err.code = 'P2025';
        throw err;
      });
      await new Promise((r) => setTimeout(r, 40));
      caught = !(resilientManager as any).roomsById.has(created.roomId);
      assert.equal(caught, true, 'Room should be evicted cleanly on P2025');
    } finally {
      (prisma as any).gameRound.update = origUpdate;
      resilientManager.shutdown();
    }
  });

  it('excludes absent/unjoined employees from game state and draw order when starting', async () => {
    const created = await createRoomRest(users.a1!.token, 'Absent Player Test', 8);
    assert.equal(created.status, 201);
    const roomId = created.json.data.room.roomId;
    const roomCode = created.json.data.room.code;

    // a4 joins via REST ONLY (never connects via Socket.IO — simulates an employee who didn't join the live lobby)
    const restJoin = await fetch(`${apiUrl}/rooms/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${users.a4!.token}`,
      },
      body: JSON.stringify({ code: roomCode }),
    });
    assert.equal(restJoin.status, 200);

    // Only a1, a2, a3 actually connect via Socket.IO
    const s1 = await connectSocket(wsUrl, users.a1!.token);
    const s2 = await connectSocket(wsUrl, users.a2!.token);
    const s3 = await connectSocket(wsUrl, users.a3!.token);
    try {
      await emitAck(s1, 'room:join', { roomCode });
      await emitAck(s2, 'room:join', { roomCode });
      await emitAck(s3, 'room:join', { roomCode });

      const startedEventPromise = waitForEvent<any>(s1, 'game:started');
      const startAck = await emitAck(s1, 'game:start', { roomId });
      assert.equal(startAck.ok, true);

      const startedEvent = await startedEventPromise;
      // Absent player a4 MUST NOT appear in players, drawOrder, or totalRounds!
      assert.equal(startedEvent.totalRounds, 3);
      assert.equal(startedEvent.state.players.length, 3);
      assert.equal(
        startedEvent.state.players.some((p: any) => p.userId === users.a4!.id),
        false,
        'Absent employee must not be shown once the game starts',
      );
      assert.equal(
        startedEvent.drawOrder.includes(users.a4!.id),
        false,
        'Absent employee must not receive a drawer turn',
      );
    } finally {
      s1.disconnect();
      s2.disconnect();
      s3.disconnect();
    }
  });
});

