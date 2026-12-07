import { CSRF_COOKIE, TOKEN_COOKIE, secureCookiesEnabled } from './config.js';
import {
  appendCookie,
  clientIp,
  HttpError,
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
} from './http.js';
import { hashPassword, verifyPassword } from './passwords.js';
import {
  assertCsrf,
  checkRateLimit,
  clearFailures,
  newCsrfToken,
  recordFailure,
  setCsrfCookie,
} from './security.js';
import { createUser, findUser, listMembers } from './store.js';
import { createToken, verifyToken } from './tokens.js';
import { normalizeEmail, validateLogin, validateRegistration } from './validation.js';

const publicUser = ({ name, email, role }) => ({ name, email, role });

/** Puts the JWT in an HttpOnly cookie — JavaScript (and so XSS) can never read it. */
async function startSession(res, user) {
  const { token, expiresAt, maxAge } = await createToken(user);
  appendCookie(
    res,
    serializeCookie(TOKEN_COOKIE, token, {
      httpOnly: true,
      secure: secureCookiesEnabled(),
      sameSite: 'Strict',
      maxAge,
    })
  );
  // Rotate the CSRF token at login so a pre-login token can't be reused.
  const csrfToken = newCsrfToken();
  setCsrfCookie(res, csrfToken);
  return { user: publicUser(user), expiresAt, csrfToken };
}

/** Reads and verifies the session cookie; throws 401 when missing/invalid/expired. */
async function requireSession(req) {
  const token = parseCookies(req.headers.cookie)[TOKEN_COOKIE];
  const session = await verifyToken(token);
  if (!session) throw new HttpError(401, 'Your session has expired. Please log in again.');
  return session;
}

const routes = {
  /** GET /api/auth/csrf — issues (or re-sends) the CSRF token. */
  'GET auth/csrf': async (req, res) => {
    const existing = parseCookies(req.headers.cookie)[CSRF_COOKIE];
    const csrfToken = existing && existing.length >= 32 ? existing : newCsrfToken();
    setCsrfCookie(res, csrfToken);
    sendJson(res, 200, { csrfToken });
  },

  /** POST /api/auth/register — validates, hashes the password, signs in. */
  'POST auth/register': async (req, res) => {
    const body = await readJsonBody(req);
    const errors = validateRegistration(body);
    if (Object.keys(errors).length) throw new HttpError(400, 'Please fix the highlighted fields', errors);

    const user = {
      name: body.name.trim().replace(/\s+/g, ' '),
      email: normalizeEmail(body.email),
      role: body.role,
      passwordHash: await hashPassword(body.password),
      createdAt: new Date().toISOString(),
    };
    if (!(await createUser(user))) {
      throw new HttpError(409, 'An account with that email already exists', {
        email: 'An account with that email already exists',
      });
    }
    sendJson(res, 201, await startSession(res, user));
  },

  /** POST /api/auth/login — checks credentials with rate limiting. */
  'POST auth/login': async (req, res) => {
    const body = await readJsonBody(req);
    const errors = validateLogin(body);
    if (Object.keys(errors).length) throw new HttpError(400, 'Please fix the highlighted fields', errors);

    const email = normalizeEmail(body.email);
    const limitKey = `${clientIp(req)}|${email}`;
    const { limited, retryAfter } = checkRateLimit(limitKey);
    if (limited) {
      res.setHeader('Retry-After', String(retryAfter));
      throw new HttpError(429, 'Too many failed attempts. Try again in a few minutes.');
    }

    const user = await findUser(email);
    // Same message for unknown email and wrong password, so attackers can't probe accounts.
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      recordFailure(limitKey);
      throw new HttpError(401, 'Invalid email or password');
    }
    clearFailures(limitKey);
    sendJson(res, 200, await startSession(res, user));
  },

  /** POST /api/auth/logout — expires the session cookie. */
  'POST auth/logout': async (req, res) => {
    appendCookie(
      res,
      serializeCookie(TOKEN_COOKIE, '', {
        httpOnly: true,
        secure: secureCookiesEnabled(),
        sameSite: 'Strict',
        maxAge: 0,
      })
    );
    sendJson(res, 200, { ok: true });
  },

  /**
   * GET /api/auth/me — who is logged in (used to restore the session on page load).
   * Guests get 200 with user: null; this is a status check, not a protected resource.
   */
  'GET auth/me': async (req, res) => {
    const token = parseCookies(req.headers.cookie)[TOKEN_COOKIE];
    const session = await verifyToken(token);
    sendJson(res, 200, session || { user: null, expiresAt: null });
  },

  /** GET /api/users/members — coach-only list of members (role checked on the server). */
  'GET users/members': async (req, res) => {
    const { user } = await requireSession(req);
    if (user.role !== 'coach') throw new HttpError(403, 'Only coaches can view members');
    sendJson(res, 200, { members: await listMembers() });
  },
};

/** Works out the route ("auth/login") from the URL, before or after host rewrites. */
export function resolveRoute(req) {
  const url = new URL(req.originalUrl || req.url || '/', 'http://localhost');
  const fromQuery = url.searchParams.get('route');
  const path = fromQuery || url.pathname.replace(/^\/api\/?/, '');
  return path.replace(/^\/+|\/+$/g, '');
}

/** Entry point shared by Vercel (api/index.js), the Vite dev server and tests. */
export async function handleApiRequest(req, res) {
  const route = resolveRoute(req);
  const method = (req.method || 'GET').toUpperCase();
  const handler = routes[`${method} ${route}`];

  try {
    if (!handler) {
      const exists = Object.keys(routes).some((key) => key.split(' ')[1] === route);
      throw new HttpError(exists ? 405 : 404, exists ? 'Method not allowed' : 'Not found');
    }
    assertCsrf(req);
    await handler(req, res);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error('[api]', error);
    sendJson(res, status, {
      error: error.expose ? error.message : 'Something went wrong on our side. Please try again.',
      ...(error.fields ? { fields: error.fields } : {}),
    });
  }
}
