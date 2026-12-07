import { randomBytes, timingSafeEqual } from 'node:crypto';
import { CSRF_COOKIE, CSRF_HEADER, secureCookiesEnabled } from './config.js';
import { appendCookie, HttpError, parseCookies, serializeCookie } from './http.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function newCsrfToken() {
  return randomBytes(32).toString('base64url');
}

/**
 * Sets the CSRF cookie (the "double submit" half the browser holds).
 * The SPA receives the same token in the JSON body of /api/auth/csrf and keeps
 * it in memory, so the cookie itself can stay HttpOnly.
 */
export function setCsrfCookie(res, token) {
  appendCookie(
    res,
    serializeCookie(CSRF_COOKIE, token, {
      httpOnly: true,
      secure: secureCookiesEnabled(),
      sameSite: 'Strict',
      maxAge: 60 * 60 * 24,
    })
  );
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * CSRF defence for state-changing requests, in two layers:
 * 1. Origin check — if the browser sends an Origin header it must match our host.
 * 2. Double-submit token — the X-CSRF-Token header must equal the CSRF cookie.
 *    A malicious site can make the browser send our cookies, but it cannot read
 *    them or set a custom header, so it cannot pass this check.
 * The auth cookie is also SameSite=Strict, so most browsers won't even send it cross-site.
 */
export function assertCsrf(req) {
  if (!UNSAFE_METHODS.has(req.method)) return;

  const origin = req.headers.origin;
  if (origin) {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = '';
    }
    if (!host || originHost !== host) {
      throw new HttpError(403, 'Cross-site request blocked');
    }
  }

  const cookieToken = parseCookies(req.headers.cookie)[CSRF_COOKIE];
  const headerToken = req.headers[CSRF_HEADER];
  if (!cookieToken || typeof headerToken !== 'string' || !safeEqual(cookieToken, headerToken)) {
    throw new HttpError(403, 'Invalid or missing CSRF token');
  }
}

/**
 * Simple in-memory rate limiter for failed logins: 5 failures per key per
 * 15 minutes. (Per server instance — a shared store would be used at scale.)
 */
const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export function checkRateLimit(key, now = Date.now()) {
  const entry = failures.get(key);
  if (!entry || now - entry.first > WINDOW_MS) return { limited: false, retryAfter: 0 };
  if (entry.count >= MAX_FAILURES) {
    return { limited: true, retryAfter: Math.ceil((entry.first + WINDOW_MS - now) / 1000) };
  }
  return { limited: false, retryAfter: 0 };
}

export function recordFailure(key, now = Date.now()) {
  const entry = failures.get(key);
  if (!entry || now - entry.first > WINDOW_MS) failures.set(key, { count: 1, first: now });
  else entry.count += 1;
}

export function clearFailures(key) {
  failures.delete(key);
}

export function resetRateLimits() {
  failures.clear();
}
