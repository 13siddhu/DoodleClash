import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { PrismaClient } from '@prisma/client';

// Configure deterministic test secrets BEFORE importing app/env modules.
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-12345';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-67890';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAME_SITE = 'lax';
process.env.FRONTEND_URL = 'http://localhost:5173';

const { createApp } = await import('../src/app.js');
const { createAuthenticateMiddleware } = await import('../src/middleware/authenticate.js');
const { createRequireActiveCompany } = await import('../src/middleware/tenant.js');
const { createAuthRouter } = await import('../src/modules/auth/auth.routes.js');
const { AuthService } = await import('../src/modules/auth/auth.service.js');
const { createCompaniesRouter } = await import('../src/modules/companies/companies.routes.js');
const { CompaniesService } = await import('../src/modules/companies/companies.service.js');
const { createInvitationsRouter } = await import('../src/modules/invitations/invitations.routes.js');
const { InvitationsService } = await import('../src/modules/invitations/invitations.service.js');
const { hashToken } = await import('../src/utils/crypto.js');

// ---------------------------------------------------------------------------
// Minimal faithful in-memory Prisma test double (used ONLY for tests when no
// live PostgreSQL DATABASE_URL is configured in the environment).
// ---------------------------------------------------------------------------

type Row = Record<string, any>;

function uuid(): string {
  return crypto.randomUUID();
}

function clone<T>(obj: T): T {
  return obj === null || obj === undefined ? obj : structuredClone(obj);
}

function matchesWhere(row: Row, where: Row | undefined, db: InMemoryDb): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === 'OR' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesWhere(row, sub, db))) return false;
      continue;
    }
    if (key === 'company' && row.companyId) {
      const comp = db.companies.get(row.companyId);
      if (!comp || !matchesWhere(comp, cond, db)) return false;
      continue;
    }
    if (key === 'user' && row.userId) {
      const usr = db.users.get(row.userId);
      if (!usr || !matchesWhere(usr, cond, db)) return false;
      continue;
    }
    if (key === 'memberships' && row.id) {
      // handled in select/include if needed
      continue;
    }
    if (key === 'companyId_userId') {
      if (row.companyId !== cond.companyId || row.userId !== cond.userId) return false;
      continue;
    }
    const val = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('not' in cond && val === cond.not) return false;
      if ('gt' in cond && !(val instanceof Date && val.getTime() > cond.gt.getTime())) return false;
      if ('lte' in cond && !(val instanceof Date && val.getTime() <= cond.lte.getTime())) return false;
      if ('contains' in cond) {
        const needle = String(cond.contains).toLowerCase();
        if (!String(val ?? '').toLowerCase().includes(needle)) return false;
      }
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

class InMemoryDb {
  companies = new Map<string, Row>();
  users = new Map<string, Row>();
  memberships = new Map<string, Row>();
  invitations = new Map<string, Row>();
  refreshTokens = new Map<string, Row>();
  emailVerificationTokens = new Map<string, Row>();

  private hydrate(table: string, row: Row, spec: any): Row {
    const out: Row = clone(row);
    const include = spec?.include;
    const select = spec?.select;

    if (include?.company || select?.company) {
      const comp = this.companies.get(row.companyId) ?? null;
      out.company = comp ? clone(comp) : null;
    }
    if (include?.user || select?.user) {
      const usr = this.users.get(row.userId) ?? null;
      out.user = usr ? clone(usr) : null;
    }
    if (include?.invitedBy || select?.invitedBy) {
      const inviter = this.users.get(row.invitedById) ?? null;
      out.invitedBy = inviter
        ? { id: inviter.id, displayName: inviter.displayName, email: inviter.email }
        : null;
    }
    if (table === 'users' && (include?.memberships || select?.memberships)) {
      const mSpec = include?.memberships ?? select?.memberships;
      let list = Array.from(this.memberships.values()).filter((m) => m.userId === row.id);
      if (mSpec?.where) list = list.filter((m) => matchesWhere(m, mSpec.where, this));
      if (mSpec?.take) list = list.slice(0, mSpec.take);
      out.memberships = list.map((m) => this.hydrate('memberships', m, mSpec));
    }
    return out;
  }

  private makeDelegate(name: keyof InMemoryDb & string) {
    const map = this[name] as Map<string, Row>;
    const self = this;
    return {
      async findUnique(args: any) {
        const where = args.where ?? {};
        const found = Array.from(map.values()).find((r) => matchesWhere(r, where, self));
        return found ? self.hydrate(name, found, args) : null;
      },
      async findFirst(args: any) {
        const list = Array.from(map.values()).filter((r) => matchesWhere(r, args?.where, self));
        const found = list[0];
        return found ? self.hydrate(name, found, args) : null;
      },
      async findMany(args: any = {}) {
        let list = Array.from(map.values()).filter((r) => matchesWhere(r, args?.where, self));
        if (args?.take) list = list.slice(0, args.take);
        return list.map((r) => self.hydrate(name, r, args));
      },
      async count(args: any = {}) {
        return Array.from(map.values()).filter((r) => matchesWhere(r, args?.where, self)).length;
      },
      async create(args: any) {
        const now = new Date();
        const row: Row = {
          id: uuid(),
          createdAt: now,
          updatedAt: now,
          joinedAt: null,
          emailVerifiedAt: null,
          lastLoginAt: null,
          logoUrl: null,
          domain: null,
          avatarUrl: null,
          acceptedAt: null,
          acceptedByUserId: null,
          revokedAt: null,
          replacedByTokenId: null,
          usedAt: null,
          ...args.data,
        };
        map.set(row.id, row);
        return self.hydrate(name, row, args);
      },
      async update(args: any) {
        const existing = Array.from(map.values()).find((r) => matchesWhere(r, args.where, self));
        if (!existing) throw new Error(`Record not found in ${name}`);
        const updated = { ...existing, ...args.data, updatedAt: new Date() };
        map.set(existing.id, updated);
        return self.hydrate(name, updated, args);
      },
      async updateMany(args: any) {
        let count = 0;
        for (const [id, row] of map.entries()) {
          if (matchesWhere(row, args.where, self)) {
            map.set(id, { ...row, ...args.data, updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      },
    };
  }

  asPrisma(): PrismaClient {
    const client: any = {
      company: this.makeDelegate('companies'),
      user: this.makeDelegate('users'),
      membership: this.makeDelegate('memberships'),
      invitation: this.makeDelegate('invitations'),
      refreshToken: this.makeDelegate('refreshTokens'),
      emailVerificationToken: this.makeDelegate('emailVerificationTokens'),
      async $transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
        return fn(client);
      },
    };
    return client as PrismaClient;
  }
}

class TestEmailCapturer {
  verificationEmails: Array<{ to: string; token: string; purpose: string }> = [];
  invitationEmails: Array<{ to: string; token: string; companyName: string; role: string }> = [];

  async sendVerificationEmail(input: any) {
    const url = new URL(input.verificationUrl);
    this.verificationEmails.push({
      to: input.to,
      token: url.searchParams.get('token') ?? '',
      purpose: input.purpose,
    });
    return { delivered: true as const, provider: 'resend' as const, messageId: `msg_${uuid()}` };
  }

  async sendInvitationEmail(input: any) {
    const url = new URL(input.acceptUrl);
    this.invitationEmails.push({
      to: input.to,
      token: url.searchParams.get('token') ?? '',
      companyName: input.companyName,
      role: input.role,
    });
    return { delivered: true as const, provider: 'resend' as const, messageId: `msg_${uuid()}` };
  }

  latestVerificationToken(email: string): string {
    const match = [...this.verificationEmails].reverse().find((e) => e.to === email);
    assert.ok(match?.token, `Expected verification email for ${email}`);
    return match.token;
  }

  latestInvitationToken(email: string): string {
    const match = [...this.invitationEmails].reverse().find((e) => e.to === email);
    assert.ok(match?.token, `Expected invitation email for ${email}`);
    return match.token;
  }
}

function extractRefreshCookie(res: Response): string | undefined {
  const headers = res.headers.getSetCookie?.() ?? [];
  const match = headers.find((h) => h.startsWith('dc_refresh_token='));
  return match?.split(';')[0];
}

describe('Phase 2: Auth, Company Management, Tenant Isolation & Invitations', () => {
  let server: http.Server;
  let baseUrl: string;
  let memDb: InMemoryDb;
  let emails: TestEmailCapturer;

  let companyAId: string;
  let companyAToken: string;
  let companyARefreshCookie: string;

  let companyBId: string;
  let companyBToken: string;
  let companyBMemberId: string;
  let companyBInviteId: string;

  let employeeAToken: string;
  let employeeAMemberId: string;

  before(async () => {
    memDb = new InMemoryDb();
    emails = new TestEmailCapturer();
    const prisma = memDb.asPrisma();

    const authGuard = createAuthenticateMiddleware(prisma);
    const tenantGuard = createRequireActiveCompany(prisma);

    const authSvc = new AuthService(prisma, emails);
    const companiesSvc = new CompaniesService(prisma);
    const invitationsSvc = new InvitationsService(prisma, emails);

    const app = createApp({
      auth: createAuthRouter({ service: authSvc, authenticate: authGuard }),
      companies: createCompaniesRouter({
        service: companiesSvc,
        authenticate: authGuard,
        requireActiveCompany: tenantGuard,
      }),
      invitations: createInvitationsRouter({
        service: invitationsSvc,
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

  async function req(path: string, init: RequestInit = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...init.headers,
      },
    });
    const json = (await res.json()) as any;
    return { status: res.status, json, res };
  }

  it('rejects protected routes without authentication', async () => {
    const { status, json } = await req('/auth/me');
    assert.equal(status, 401);
    assert.equal(json.success, false);
  });

  it('registers Company A with hashed password & hashed verification token', async () => {
    const { status, json } = await req('/auth/register-company', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'Acme Corp',
        companyDomain: 'acme.com',
        timezone: 'Asia/Kolkata',
        adminName: 'Alice Admin',
        email: 'alice@acme.com',
        password: 'StrongPassword1',
      }),
    });

    assert.equal(status, 201);
    assert.equal(json.data.company.status, 'PENDING_VERIFICATION');
    assert.equal(json.data.user.passwordHash, undefined);
    companyAId = json.data.company.id;

    // Verify password and token are NEVER stored in plaintext
    const storedUser = Array.from(memDb.users.values()).find((u) => u.email === 'alice@acme.com')!;
    assert.ok(storedUser.passwordHash.startsWith('$argon2id$'));
    assert.notEqual(storedUser.passwordHash, 'StrongPassword1');

    const rawToken = emails.latestVerificationToken('alice@acme.com');
    const storedToken = Array.from(memDb.emailVerificationTokens.values())[0]!;
    assert.equal(storedToken.tokenHash, hashToken(rawToken));
    assert.notEqual(storedToken.tokenHash, rawToken);
  });

  it('rejects duplicate email registration', async () => {
    const { status, json } = await req('/auth/register-company', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'Acme Duplicate',
        adminName: 'Alice Two',
        email: 'alice@acme.com',
        password: 'StrongPassword1',
      }),
    });
    assert.equal(status, 409);
    assert.equal(json.error.code, 'EMAIL_ALREADY_EXISTS');
  });

  it('blocks login before email verification', async () => {
    const { status, json } = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@acme.com', password: 'StrongPassword1' }),
    });
    assert.equal(status, 403);
    assert.equal(json.error.code, 'EMAIL_NOT_VERIFIED');
  });

  it('verifies Company A email once and rejects reuse & expired tokens', async () => {
    const token = emails.latestVerificationToken('alice@acme.com');

    const first = await req('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    assert.equal(first.status, 200);
    assert.equal(first.json.data.verified, true);

    const reuse = await req('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    assert.equal(reuse.status, 409);
    assert.equal(reuse.json.error.code, 'TOKEN_ALREADY_USED');

    // Insert expired token directly to verify expiry handling
    const expiredRaw = 'expired-test-token-value-1234567890';
    const alice = Array.from(memDb.users.values()).find((u) => u.email === 'alice@acme.com')!;
    memDb.emailVerificationTokens.set('exp-id', {
      id: 'exp-id',
      userId: alice.id,
      companyId: companyAId,
      email: alice.email,
      purpose: 'COMPANY_REGISTRATION',
      tokenHash: hashToken(expiredRaw),
      expiresAt: new Date(Date.now() - 60_000),
      usedAt: null,
      createdAt: new Date(),
    });
    const expired = await req('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: expiredRaw }),
    });
    assert.equal(expired.status, 410);
    assert.equal(expired.json.error.code, 'TOKEN_EXPIRED');
  });

  it('logs in with valid credentials, rejects wrong password, and rotates refresh tokens', async () => {
    const bad = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@acme.com', password: 'WrongPassword1' }),
    });
    assert.equal(bad.status, 401);
    assert.equal(bad.json.error.code, 'INVALID_CREDENTIALS');

    const good = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@acme.com', password: 'StrongPassword1' }),
    });
    assert.equal(good.status, 200);
    assert.ok(good.json.data.accessToken);
    assert.equal(good.json.data.refreshToken, undefined); // never exposed in JSON body
    const cookie1 = extractRefreshCookie(good.res);
    assert.ok(cookie1);
    companyAToken = good.json.data.accessToken;

    // Rotate refresh token
    const rotated = await req('/auth/refresh', {
      method: 'POST',
      headers: { Cookie: cookie1 },
    });
    assert.equal(rotated.status, 200);
    const cookie2 = extractRefreshCookie(rotated.res);
    assert.ok(cookie2);
    assert.notEqual(cookie2, cookie1);

    // Presenting old revoked refresh token triggers reuse detection & revokes session family
    const reused = await req('/auth/refresh', {
      method: 'POST',
      headers: { Cookie: cookie1 },
    });
    assert.equal(reused.status, 401);
    assert.equal(reused.json.error.code, 'REFRESH_TOKEN_REUSED');

    // Cookie2 should now also be revoked!
    const afterReuse = await req('/auth/refresh', {
      method: 'POST',
      headers: { Cookie: cookie2 },
    });
    assert.equal(afterReuse.status, 401);

    // Sign back in cleanly for subsequent tests
    const relogin = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@acme.com', password: 'StrongPassword1' }),
    });
    assert.equal(relogin.status, 200);
    companyAToken = relogin.json.data.accessToken;
    companyARefreshCookie = extractRefreshCookie(relogin.res)!;
  });

  it('registers & verifies Company B for cross-tenant isolation tests', async () => {
    const reg = await req('/auth/register-company', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'Beta Labs',
        adminName: 'Bob Admin',
        email: 'bob@beta.io',
        password: 'BetaPassword1',
      }),
    });
    assert.equal(reg.status, 201);
    companyBId = reg.json.data.company.id;

    await req('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: emails.latestVerificationToken('bob@beta.io') }),
    });

    const login = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'bob@beta.io', password: 'BetaPassword1' }),
    });
    assert.equal(login.status, 200);
    companyBToken = login.json.data.accessToken;

    const membersRes = await req('/companies/current/members', {
      headers: { Authorization: `Bearer ${companyBToken}` },
    });
    assert.equal(membersRes.status, 200);
    companyBMemberId = membersRes.json.data.members[0].id;

    const inviteRes = await req('/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${companyBToken}` },
      body: JSON.stringify({ email: 'secret@beta.io', role: 'EMPLOYEE' }),
    });
    assert.equal(inviteRes.status, 201);
    companyBInviteId = inviteRes.json.data.invitation.id;
  });

  it('enforces complete invitation lifecycle and employee onboarding', async () => {
    // 1. Invite employee to Company A
    const createRes = await req('/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${companyAToken}` },
      body: JSON.stringify({ email: 'eve@acme.com', role: 'EMPLOYEE' }),
    });
    assert.equal(createRes.status, 201);
    const eveToken = emails.latestInvitationToken('eve@acme.com');

    // Stored invitation token must be hashed
    const invRow = Array.from(memDb.invitations.values()).find((i) => i.email === 'eve@acme.com')!;
    assert.equal(invRow.tokenHash, hashToken(eveToken));
    assert.notEqual(invRow.tokenHash, eveToken);

    // 2. Verify invitation publicly
    const verifyRes = await req(`/invitations/verify/${encodeURIComponent(eveToken)}`);
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.data.companyName, 'Acme Corp');
    assert.equal(verifyRes.json.data.existingUser, false);

    // 3. Reject mismatched email acceptance
    const mismatch = await req('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({
        token: eveToken,
        email: 'hacker@evil.com',
        displayName: 'Eve',
        password: 'EvePassword1',
      }),
    });
    assert.equal(mismatch.status, 403);
    assert.equal(mismatch.json.error.code, 'INVITATION_EMAIL_MISMATCH');

    // 4. Accept valid invitation (creates PENDING_VERIFICATION membership)
    const accept = await req('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({
        token: eveToken,
        email: 'eve@acme.com',
        displayName: 'Eve Employee',
        password: 'EvePassword1',
      }),
    });
    assert.equal(accept.status, 200);
    assert.equal(accept.json.data.membershipStatus, 'PENDING_VERIFICATION');
    assert.equal(accept.json.data.verificationRequired, true);

    // 5. Reject duplicate acceptance
    const dupAccept = await req('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({
        token: eveToken,
        email: 'eve@acme.com',
        displayName: 'Eve Two',
        password: 'EvePassword1',
      }),
    });
    assert.equal(dupAccept.status, 409);
    assert.equal(dupAccept.json.error.code, 'INVITATION_ACCEPTED');

    // 6. Verify Eve's email & login as EMPLOYEE
    await req('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: emails.latestVerificationToken('eve@acme.com') }),
    });
    const eveLogin = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'eve@acme.com', password: 'EvePassword1' }),
    });
    assert.equal(eveLogin.status, 200);
    employeeAToken = eveLogin.json.data.accessToken;

    const aMembers = await req('/companies/current/members', {
      headers: { Authorization: `Bearer ${companyAToken}` },
    });
    employeeAMemberId = aMembers.json.data.members.find((m: any) => m.user.email === 'eve@acme.com').id;
  });

  it('rejects revoked and expired invitations', async () => {
    const revInvite = await req('/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${companyAToken}` },
      body: JSON.stringify({ email: 'revoked@acme.com', role: 'EMPLOYEE' }),
    });
    const revId = revInvite.json.data.invitation.id;
    const revToken = emails.latestInvitationToken('revoked@acme.com');

    const del = await req(`/invitations/${revId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${companyAToken}` },
    });
    assert.equal(del.status, 200);

    const checkRev = await req(`/invitations/verify/${encodeURIComponent(revToken)}`);
    assert.equal(checkRev.status, 410);
    assert.equal(checkRev.json.error.code, 'INVITATION_REVOKED');

    // Expired invitation
    const expToken = 'expired-invite-token-value-1234567890';
    const alice = Array.from(memDb.users.values()).find((u) => u.email === 'alice@acme.com')!;
    memDb.invitations.set('exp-inv-id', {
      id: 'exp-inv-id',
      companyId: companyAId,
      email: 'late@acme.com',
      role: 'EMPLOYEE',
      tokenHash: hashToken(expToken),
      invitedById: alice.id,
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 10_000),
      acceptedAt: null,
      acceptedByUserId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const checkExp = await req(`/invitations/verify/${encodeURIComponent(expToken)}`);
    assert.equal(checkExp.status, 410);
    assert.equal(checkExp.json.error.code, 'INVITATION_EXPIRED');
  });

  it('handles bulk invitations cleanly with deduplication and skipping existing members', async () => {
    const res = await req('/invitations/bulk', {
      method: 'POST',
      headers: { Authorization: `Bearer ${companyAToken}` },
      body: JSON.stringify({
        emails: ['new1@acme.com', 'NEW1@acme.com', 'eve@acme.com', 'new2@acme.com'],
        role: 'EMPLOYEE',
      }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.invited.length, 2);
    assert.equal(res.json.data.skipped.length, 1); // eve@acme.com already active
    assert.equal(res.json.data.failed.length, 0);
  });

  it('enforces RBAC and prevents cross-company tenant access', async () => {
    // Employee CAN view their company profile
    const empCompany = await req('/companies/current', {
      headers: { Authorization: `Bearer ${employeeAToken}` },
    });
    assert.equal(empCompany.status, 200);

    // Employee CANNOT perform admin actions
    assert.equal(
      (
        await req('/companies/current', {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${employeeAToken}` },
          body: JSON.stringify({ name: 'Hacked' }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await req('/companies/current/members', {
          headers: { Authorization: `Bearer ${employeeAToken}` },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await req('/invitations', {
          method: 'POST',
          headers: { Authorization: `Bearer ${employeeAToken}` },
          body: JSON.stringify({ email: 'sneaky@acme.com', role: 'EMPLOYEE' }),
        })
      ).status,
      403,
    );

    // Company A admin CANNOT read or mutate Company B's resources
    assert.equal(
      (
        await req(`/companies/current/members/${companyBMemberId}`, {
          headers: { Authorization: `Bearer ${companyAToken}` },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await req(`/companies/current/members/${companyBMemberId}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${companyAToken}` },
          body: JSON.stringify({ status: 'SUSPENDED' }),
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await req(`/invitations/${companyBInviteId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${companyAToken}` },
        })
      ).status,
      404,
    );

    // Company A admin CANNOT impersonate Company B via X-Company-Id header
    assert.equal(
      (
        await req('/companies/current', {
          headers: {
            Authorization: `Bearer ${companyAToken}`,
            'X-Company-Id': companyBId,
          },
        })
      ).status,
      403,
    );

    // Last active COMPANY_ADMIN cannot be demoted
    const aliceMember = (
      await req('/companies/current/members', {
        headers: { Authorization: `Bearer ${companyAToken}` },
      })
    ).json.data.members.find((m: any) => m.user.email === 'alice@acme.com');

    const lastAdmin = await req(`/companies/current/members/${aliceMember.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${companyAToken}` },
      body: JSON.stringify({ role: 'EMPLOYEE' }),
    });
    assert.equal(lastAdmin.status, 400);
    assert.equal(lastAdmin.json.error.code, 'LAST_ADMIN_PROTECTED');
  });

  it('rejects suspended memberships and supports multi-company membership switching', async () => {
    // Suspend Eve in Company A
    const suspend = await req(`/companies/current/members/${employeeAMemberId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${companyAToken}` },
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    assert.equal(suspend.status, 200);

    const blocked = await req('/companies/current', {
      headers: { Authorization: `Bearer ${employeeAToken}` },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.error.code, 'MEMBERSHIP_INACTIVE');

    // Invite existing verified user Alice into Company B -> activates immediately
    await req('/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${companyBToken}` },
      body: JSON.stringify({ email: 'alice@acme.com', role: 'EMPLOYEE' }),
    });
    const aliceBToken = emails.latestInvitationToken('alice@acme.com');
    const acceptB = await req('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({
        token: aliceBToken,
        email: 'alice@acme.com',
        existingAccountPassword: 'StrongPassword1',
      }),
    });
    assert.equal(acceptB.status, 200);
    assert.equal(acceptB.json.data.membershipStatus, 'ACTIVE');
    assert.equal(acceptB.json.data.verificationRequired, false);

    // Alice can now explicitly access Company B via X-Company-Id as EMPLOYEE
    const switchToB = await req('/companies/current', {
      headers: {
        Authorization: `Bearer ${companyAToken}`,
        'X-Company-Id': companyBId,
      },
    });
    assert.equal(switchToB.status, 200);
    assert.equal(switchToB.json.data.company.name, 'Beta Labs');
    assert.equal(switchToB.json.data.currentMembership.role, 'EMPLOYEE');

    // And still CANNOT perform admin actions inside Company B
    const adminInB = await req('/companies/current/members', {
      headers: {
        Authorization: `Bearer ${companyAToken}`,
        'X-Company-Id': companyBId,
      },
    });
    assert.equal(adminInB.status, 403);
  });

  it('revokes refresh token on logout', async () => {
    const out = await req('/auth/logout', {
      method: 'POST',
      headers: { Cookie: companyARefreshCookie },
    });
    assert.equal(out.status, 200);
    assert.equal(out.json.data.loggedOut, true);

    const tryRefresh = await req('/auth/refresh', {
      method: 'POST',
      headers: { Cookie: companyARefreshCookie },
    });
    assert.equal(tryRefresh.status, 401);
  });
});
