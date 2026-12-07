/**
 * Server-side configuration, read from environment variables.
 * Nothing in this folder is ever bundled into the browser build.
 */

export const TOKEN_COOKIE = 'gymlog_token';
export const CSRF_COOKIE = 'gymlog_csrf';
export const CSRF_HEADER = 'x-csrf-token';

/** JWT lifetime in seconds (default 2 hours). */
export function tokenTtlSeconds() {
  const value = Number(process.env.JWT_TTL_SECONDS);
  return Number.isFinite(value) && value > 0 ? value : 2 * 60 * 60;
}

export function isProduction() {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

const DEV_SECRET = 'gymlog-dev-only-secret-change-me-0123456789abcdef';

/**
 * The HMAC key used to sign JWTs. In production the app refuses to issue
 * tokens unless a strong JWT_SECRET is configured in the hosting platform.
 */
export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 32) return new TextEncoder().encode(secret);
  if (isProduction()) {
    const error = /** @type {Error & { status: number, expose: boolean }} */ (
      new Error('JWT_SECRET is missing or shorter than 32 characters')
    );
    error.status = 500;
    error.expose = false;
    throw error;
  }
  return new TextEncoder().encode(DEV_SECRET);
}

/** Cookies get the Secure flag everywhere except plain-http local development. */
export function secureCookiesEnabled() {
  return isProduction() || process.env.COOKIE_SECURE === 'true';
}
