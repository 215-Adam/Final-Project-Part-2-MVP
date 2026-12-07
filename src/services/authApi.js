import { AUTH_API_URL } from '../config';

/**
 * Client for GymLog's auth API.
 *
 * Security model:
 * - The JWT lives in an HttpOnly cookie set by the server. This file never sees
 *   it, and nothing stores it in localStorage/sessionStorage, so an XSS bug
 *   could not steal it.
 * - State-changing requests send an X-CSRF-Token header (double-submit token).
 *   The token is kept in memory only.
 */

/** @typedef {{ name: string, email: string, role: 'member' | 'coach' }} User */
/** @typedef {{ user: User, expiresAt: number }} Session */

export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {Record<string, string>} [fields]
   */
  constructor(message, status, fields = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
  }
}

/** @type {string | null} */
let csrfToken = null;
/** @type {Set<(message: string) => void>} */
const unauthorizedListeners = new Set();

/** Lets AuthContext react when any protected call comes back 401 (e.g. token expired). */
export function onUnauthorized(listener) {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

/** Test helper. */
export function resetAuthClient() {
  csrfToken = null;
  unauthorizedListeners.clear();
}

/**
 * @typedef {{ method?: string, body?: unknown, notifyOnUnauthorized?: boolean }} RequestOptions
 */

/**
 * @param {string} path
 * @param {RequestOptions} [options]
 * @returns {Promise<{ response: Response, data: any }>}
 */
async function rawRequest(path, { method = 'GET', body } = {}) {
  /** @type {Record<string, string>} */
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;

  let response;
  try {
    response = await fetch(`${AUTH_API_URL}${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  return { response, data };
}

export async function getCsrfToken({ refresh = false } = {}) {
  if (csrfToken && !refresh) return csrfToken;
  const { response, data } = await rawRequest('/auth/csrf');
  if (!response.ok || typeof data.csrfToken !== 'string') {
    throw new ApiError('Could not start a secure session. Please refresh the page.', response.status);
  }
  csrfToken = data.csrfToken;
  return csrfToken;
}

/**
 * Sends a request; for POST it makes sure a CSRF token exists and retries once
 * with a fresh token if the server rejected it (e.g. the cookie expired).
 * @param {string} path
 * @param {RequestOptions} [options]
 * @returns {Promise<any>}
 */
async function request(path, { method = 'GET', body, notifyOnUnauthorized = false } = {}) {
  if (method !== 'GET') await getCsrfToken();
  let { response, data } = await rawRequest(path, { method, body });

  if (response.status === 403 && /csrf/i.test(data.error || '') && method !== 'GET') {
    await getCsrfToken({ refresh: true });
    ({ response, data } = await rawRequest(path, { method, body }));
  }

  if (!response.ok) {
    const message = data.error || `Request failed (${response.status})`;
    if (response.status === 401 && notifyOnUnauthorized) {
      unauthorizedListeners.forEach((listener) => listener(message));
    }
    throw new ApiError(message, response.status, data.fields || {});
  }
  // A login/register response carries a rotated CSRF token.
  if (typeof data.csrfToken === 'string') csrfToken = data.csrfToken;
  return data;
}

/** @returns {Promise<Session>} */
export function login(email, password) {
  return request('/auth/login', { method: 'POST', body: { email, password } });
}

/** @returns {Promise<Session>} */
export function register({ name, email, password, role }) {
  return request('/auth/register', { method: 'POST', body: { name, email, password, role } });
}

export async function logout() {
  try {
    await request('/auth/logout', { method: 'POST' });
  } finally {
    csrfToken = null;
  }
}

/** Restores the session from the cookie. Resolves null when not logged in. */
export async function fetchSession() {
  try {
    const data = await request('/auth/me');
    return data && data.user ? /** @type {Session} */ (data) : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** Coach-only: members to assign plans to. */
export async function fetchMembers() {
  const data = await request('/users/members', { notifyOnUnauthorized: true });
  return /** @type {{ name: string, email: string }[]} */ (data.members);
}
