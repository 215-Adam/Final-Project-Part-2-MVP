// @vitest-environment node
import { Readable } from 'node:stream';
import { SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleApiRequest, resolveRoute } from './router.js';
import { resetRateLimits } from './security.js';
import { resetMemoryStore } from './store.js';
import { parseCookies, serializeCookie } from './http.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { validateRegistration } from './validation.js';

/** Minimal stand-in for Node's ServerResponse. */
function createResponse() {
  const headers = {};
  return {
    statusCode: 200,
    body: '',
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    getHeader(name) {
      return headers[name.toLowerCase()];
    },
    end(chunk) {
      this.body = chunk || '';
    },
    headers,
    json() {
      return JSON.parse(this.body);
    },
    cookies() {
      return [].concat(headers['set-cookie'] || []);
    },
  };
}

/** A tiny cookie-jar client that calls the router directly. */
function createClient() {
  const jar = {};
  async function call(method, path, { body, headers = {}, csrf = true } = {}) {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
    Object.assign(req, {
      method,
      url: `/api/${path}`,
      headers: {
        host: 'gymlog.test',
        cookie: Object.entries(jar)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        ...(csrf && method !== 'GET' && jar.gymlog_csrf ? { 'x-csrf-token': jar.gymlog_csrf } : {}),
        ...headers,
      },
      socket: { remoteAddress: '127.0.0.1' },
    });
    const res = createResponse();
    await handleApiRequest(req, res);
    for (const cookie of res.cookies()) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = decodeURIComponent(pair.slice(index + 1));
      if (/Max-Age=0/.test(cookie)) delete jar[name];
      else jar[name] = value;
    }
    return res;
  }
  return { call, jar };
}

const MEMBER = { email: 'member@gymlog.test', password: 'member123' };
const COACH = { email: 'coach@gymlog.test', password: 'coach123' };

async function loggedInClient(credentials = MEMBER) {
  const client = createClient();
  await client.call('GET', 'auth/csrf');
  const res = await client.call('POST', 'auth/login', { body: credentials });
  expect(res.statusCode).toBe(200);
  return client;
}

beforeEach(() => {
  resetMemoryStore();
  resetRateLimits();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('routing', () => {
  it('resolves routes from the path or the rewrite query', () => {
    expect(resolveRoute({ url: '/api/auth/login' })).toBe('auth/login');
    expect(resolveRoute({ url: '/api?route=auth/me' })).toBe('auth/me');
    expect(resolveRoute({ url: '/auth/csrf', originalUrl: '/api/auth/csrf' })).toBe('auth/csrf');
  });

  it('returns 404 for unknown routes and 405 for wrong methods', async () => {
    const client = createClient();
    expect((await client.call('GET', 'nope')).statusCode).toBe(404);
    expect((await client.call('GET', 'auth/login')).statusCode).toBe(405);
  });

  it('sends JSON with no-store and nosniff headers', async () => {
    const res = await createClient().call('GET', 'auth/csrf');
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('CSRF protection', () => {
  it('issues a token and an HttpOnly SameSite=Strict cookie', async () => {
    const client = createClient();
    const res = await client.call('GET', 'auth/csrf');
    expect(res.json().csrfToken).toHaveLength(43);
    expect(res.cookies()[0]).toMatch(/gymlog_csrf=.+HttpOnly; SameSite=Strict/);
    expect(client.jar.gymlog_csrf).toBe(res.json().csrfToken);
  });

  it('reuses an existing CSRF cookie instead of rotating on every call', async () => {
    const client = createClient();
    const first = (await client.call('GET', 'auth/csrf')).json().csrfToken;
    const second = (await client.call('GET', 'auth/csrf')).json().csrfToken;
    expect(second).toBe(first);
  });

  it('rejects a POST without the X-CSRF-Token header', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', { body: MEMBER, csrf: false });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toMatch(/csrf/i);
  });

  it('rejects a POST whose header does not match the cookie', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', {
      body: MEMBER,
      csrf: false,
      headers: { 'x-csrf-token': 'forged-token-value' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('rejects a cross-site Origin even with a valid token', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', {
      body: MEMBER,
      headers: { origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('Cross-site request blocked');
  });

  it('accepts a same-origin Origin header', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', {
      body: MEMBER,
      headers: { origin: 'https://gymlog.test' },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('login', () => {
  it('logs in, sets an HttpOnly JWT cookie, and never returns the password hash', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', { body: { ...MEMBER, email: ' MEMBER@GymLog.test ' } });

    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.user).toEqual({ name: 'Maya Member', email: 'member@gymlog.test', role: 'member' });
    expect(JSON.stringify(data)).not.toMatch(/password|scrypt/i);
    expect(data.expiresAt).toBeGreaterThan(Date.now());

    const tokenCookie = res.cookies().find((c) => c.startsWith('gymlog_token='));
    expect(tokenCookie).toMatch(/HttpOnly/);
    expect(tokenCookie).toMatch(/SameSite=Strict/);
    expect(tokenCookie).toMatch(/Max-Age=7200/);
    expect(client.jar.gymlog_token.split('.')).toHaveLength(3); // header.payload.signature
  });

  it('rotates the CSRF token on login', async () => {
    const client = createClient();
    const before = (await client.call('GET', 'auth/csrf')).json().csrfToken;
    const res = await client.call('POST', 'auth/login', { body: MEMBER });
    expect(res.json().csrfToken).not.toBe(before);
    expect(client.jar.gymlog_csrf).toBe(res.json().csrfToken);
  });

  it('uses the same message for a wrong password and an unknown email', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const wrong = await client.call('POST', 'auth/login', { body: { ...MEMBER, password: 'nope1234' } });
    const unknown = await client.call('POST', 'auth/login', {
      body: { email: 'ghost@gymlog.test', password: 'nope1234' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().error).toBe(unknown.json().error);
    expect(client.jar.gymlog_token).toBeUndefined();
  });

  it('validates required fields', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', { body: { email: '', password: '' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().fields).toEqual({ email: 'Email is required', password: 'Password is required' });
  });

  it('rejects bodies that are not JSON objects', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', { body: ['not', 'an', 'object'] });
    expect(res.statusCode).toBe(400);
  });

  it('locks out after 5 failed attempts and sends Retry-After', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    for (let i = 0; i < 5; i += 1) {
      const res = await client.call('POST', 'auth/login', { body: { ...MEMBER, password: 'wrong999' } });
      expect(res.statusCode).toBe(401);
    }
    const locked = await client.call('POST', 'auth/login', { body: MEMBER });
    expect(locked.statusCode).toBe(429);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('register', () => {
  const NEW_USER = { name: 'Tess Trainee', email: 'tess@gymlog.test', password: 'Lifting2026', role: 'member' };

  it('creates an account, signs the user in, and lists them for coaches', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/register', { body: NEW_USER });
    expect(res.statusCode).toBe(201);
    expect(res.json().user).toEqual({ name: 'Tess Trainee', email: 'tess@gymlog.test', role: 'member' });
    expect(client.jar.gymlog_token).toBeTruthy();

    const coach = await loggedInClient(COACH);
    const members = (await coach.call('GET', 'users/members')).json().members;
    expect(members.map((m) => m.email)).toEqual(['member@gymlog.test', 'tess@gymlog.test']);
    expect(JSON.stringify(members)).not.toMatch(/password/i);
  });

  it('refuses a duplicate email (case-insensitive), including demo accounts', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    await client.call('POST', 'auth/register', { body: NEW_USER });
    const again = await client.call('POST', 'auth/register', { body: { ...NEW_USER, email: 'TESS@gymlog.test' } });
    expect(again.statusCode).toBe(409);
    const demo = await client.call('POST', 'auth/register', { body: { ...NEW_USER, email: MEMBER.email } });
    expect(demo.statusCode).toBe(409);
  });

  it('rejects script/HTML in names, weak passwords and unknown roles', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/register', {
      body: { name: '<img src=x onerror=alert(1)>', email: 'bad', password: 'password', role: 'admin' },
    });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json().fields).sort()).toEqual(['email', 'name', 'password', 'role']);
  });

  it('lets the new account log in with its password', async () => {
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    await client.call('POST', 'auth/register', { body: NEW_USER });
    const fresh = createClient();
    await fresh.call('GET', 'auth/csrf');
    const res = await fresh.call('POST', 'auth/login', {
      body: { email: NEW_USER.email, password: NEW_USER.password },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('session, logout and roles', () => {
  it('returns the user from a valid cookie and null for guests', async () => {
    const client = await loggedInClient();
    expect((await client.call('GET', 'auth/me')).json().user.email).toBe('member@gymlog.test');
    expect((await createClient().call('GET', 'auth/me')).json()).toEqual({ user: null, expiresAt: null });
  });

  it('logout expires the cookie so /me no longer finds a user', async () => {
    const client = await loggedInClient();
    const res = await client.call('POST', 'auth/logout');
    expect(res.statusCode).toBe(200);
    expect(res.cookies()[0]).toMatch(/gymlog_token=; .*Max-Age=0/);
    expect((await client.call('GET', 'auth/me')).json().user).toBeNull();
  });

  it('rejects a tampered token', async () => {
    const client = await loggedInClient();
    const [header, , signature] = client.jar.gymlog_token.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ sub: 'member@gymlog.test', role: 'coach' })).toString(
      'base64url'
    );
    client.jar.gymlog_token = `${header}.${forgedPayload}.${signature}`;
    expect((await client.call('GET', 'auth/me')).json().user).toBeNull();
    expect((await client.call('GET', 'users/members')).statusCode).toBe(401);
  });

  it('rejects a token signed with a different secret or with alg "none"', async () => {
    const client = createClient();
    client.jar.gymlog_token = await new SignJWT({ role: 'coach', name: 'Mallory' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('mallory@evil.test')
      .setIssuer('gymlog')
      .setAudience('gymlog-web')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('a-completely-different-secret-value-123456'));
    expect((await client.call('GET', 'users/members')).statusCode).toBe(401);

    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
      '{"sub":"x","role":"coach"}'
    ).toString('base64url')}.`;
    client.jar.gymlog_token = none;
    expect((await client.call('GET', 'users/members')).statusCode).toBe(401);
  });

  it('treats an expired token as logged out', async () => {
    vi.stubEnv('JWT_TTL_SECONDS', '1');
    const client = await loggedInClient();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 5000);
    const res = await client.call('GET', 'users/members');
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toMatch(/expired/i);
  });

  it('only lets coaches list members (checked on the server)', async () => {
    const member = await loggedInClient(MEMBER);
    expect((await member.call('GET', 'users/members')).statusCode).toBe(403);
    expect((await createClient().call('GET', 'users/members')).statusCode).toBe(401);
    const coach = await loggedInClient(COACH);
    expect((await coach.call('GET', 'users/members')).statusCode).toBe(200);
  });
});

describe('production configuration', () => {
  it('refuses to sign tokens in production without a strong JWT_SECRET, without leaking details', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('JWT_SECRET', 'too-short');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', { body: MEMBER });
    expect(res.statusCode).toBe(500);
    expect(res.json().error).not.toMatch(/JWT_SECRET/);
    expect(spy).toHaveBeenCalled();
  });

  it('adds the Secure flag to cookies in production', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('JWT_SECRET', 'x'.repeat(48));
    const client = createClient();
    await client.call('GET', 'auth/csrf');
    const res = await client.call('POST', 'auth/login', { body: MEMBER });
    expect(res.statusCode).toBe(200);
    expect(res.cookies().every((c) => /; Secure/.test(c))).toBe(true);
  });
});

describe('helpers', () => {
  it('hashes passwords with a random salt and verifies them in constant time', async () => {
    const a = await hashPassword('Lifting2026');
    const b = await hashPassword('Lifting2026');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(await verifyPassword('Lifting2026', a)).toBe(true);
    expect(await verifyPassword('lifting2026', a)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });

  it('parses and serializes cookies', () => {
    expect(parseCookies('a=1; b=hello%20world; broken; =x')).toEqual({ a: '1', b: 'hello world' });
    expect(serializeCookie('t', 'v', { httpOnly: true, secure: true, maxAge: 0 })).toBe(
      't=v; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Strict'
    );
  });

  it('accepts international names and rejects too-long ones', () => {
    expect(validateRegistration({ name: "José O'Brien-Núñez", email: 'a@b.co', password: 'abc12345', role: 'coach' })).toEqual({});
    expect(validateRegistration({ name: 'x'.repeat(51), email: 'a@b.co', password: 'abc12345', role: 'coach' }).name).toBeTruthy();
  });
});
