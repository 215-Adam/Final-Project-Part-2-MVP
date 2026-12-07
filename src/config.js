/**
 * Client-side configuration from Vite environment variables.
 * Only variables prefixed with VITE_ are exposed to the browser, so nothing
 * secret (like JWT_SECRET) can ever end up here.
 */
const env = import.meta.env;

/** Base URL of the wger REST API (no trailing slash). */
export const WGER_API_URL = (env.VITE_WGER_API_URL || 'https://wger.de/api/v2').replace(/\/$/, '');

/** Base URL of GymLog's own auth API. Same origin by default. */
export const AUTH_API_URL = (env.VITE_AUTH_API_URL || '/api').replace(/\/$/, '');
