import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from './authApi';
import { jsonResponse } from '../test/utils';

const SESSION = { user: { name: 'Maya', email: 'm@x.co', role: 'member' }, expiresAt: 123 };

let fetchMock;

beforeEach(() => {
  authApi.resetAuthClient();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Queues responses in order: each entry is [data, status]. */
function respond(...responses) {
  for (const [data, status = 200] of responses) {
    fetchMock.mockResolvedValueOnce(jsonResponse(data, status));
  }
}

const callAt = (index) => {
  const [url, init] = fetchMock.mock.calls[index];
  return { url, ...init, body: init.body ? JSON.parse(init.body) : undefined };
};

describe('authApi', () => {
  it('fetches a CSRF token first, then sends it with the login request', async () => {
    respond([{ csrfToken: 'tok-1' }], [{ ...SESSION, csrfToken: 'tok-2' }]);
    const session = await authApi.login('m@x.co', 'secret123');

    expect(session.user.email).toBe('m@x.co');
    expect(callAt(0)).toMatchObject({ url: '/api/auth/csrf', method: 'GET' });
    const loginCall = callAt(1);
    expect(loginCall).toMatchObject({ url: '/api/auth/login', method: 'POST', credentials: 'same-origin' });
    expect(loginCall.headers['X-CSRF-Token']).toBe('tok-1');
    expect(loginCall.body).toEqual({ email: 'm@x.co', password: 'secret123' });
  });

  it('uses the rotated CSRF token from the login response for the next request', async () => {
    respond([{ csrfToken: 'tok-1' }], [{ ...SESSION, csrfToken: 'tok-2' }], [{ ok: true }]);
    await authApi.login('m@x.co', 'secret123');
    await authApi.logout();
    expect(callAt(2).headers['X-CSRF-Token']).toBe('tok-2');
  });

  it('retries once with a fresh token when the server rejects the CSRF token', async () => {
    respond(
      [{ csrfToken: 'stale' }],
      [{ error: 'Invalid or missing CSRF token' }, 403],
      [{ csrfToken: 'fresh' }],
      [SESSION]
    );
    await expect(authApi.login('m@x.co', 'secret123')).resolves.toEqual(SESSION);
    expect(callAt(3).headers['X-CSRF-Token']).toBe('fresh');
  });

  it('throws ApiError with status and field errors', async () => {
    respond([{ csrfToken: 't' }], [{ error: 'Please fix the highlighted fields', fields: { email: 'Taken' } }, 409]);
    const error = await authApi.register({ name: 'A B', email: 'm@x.co', password: 'abc12345', role: 'member' }).catch((e) => e);
    expect(error).toBeInstanceOf(authApi.ApiError);
    expect(error.status).toBe(409);
    expect(error.fields).toEqual({ email: 'Taken' });
  });

  it('turns network failures into a friendly message', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(authApi.fetchSession()).rejects.toThrow(/could not reach the server/i);
  });

  it('handles a response that is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(new SyntaxError('bad json'), 502));
    await expect(authApi.fetchSession()).rejects.toThrow('Request failed (502)');
  });

  it('fetchSession returns null for guests and for 401', async () => {
    respond([{ user: null, expiresAt: null }]);
    await expect(authApi.fetchSession()).resolves.toBeNull();
    respond([{ error: 'expired' }, 401]);
    await expect(authApi.fetchSession()).resolves.toBeNull();
  });

  it('notifies listeners when a protected call returns 401', async () => {
    const listener = vi.fn();
    const unsubscribe = authApi.onUnauthorized(listener);
    respond([{ error: 'Your session has expired. Please log in again.' }, 401]);
    await expect(authApi.fetchMembers()).rejects.toThrow(/expired/);
    expect(listener).toHaveBeenCalledWith('Your session has expired. Please log in again.');

    unsubscribe();
    respond([{ error: 'expired' }, 401]);
    await authApi.fetchMembers().catch(() => {});
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('forgets the CSRF token after logout even if the request fails', async () => {
    respond([{ csrfToken: 'tok-1' }]);
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(authApi.logout()).rejects.toThrow();
    respond([{ csrfToken: 'tok-new' }], [SESSION]);
    await authApi.login('m@x.co', 'secret123');
    expect(callAt(2).url).toBe('/api/auth/csrf');
  });

  it('never writes tokens to web storage', async () => {
    respond([{ csrfToken: 'tok-1' }], [{ ...SESSION, csrfToken: 'tok-2' }]);
    await authApi.login('m@x.co', 'secret123');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('reports a CSRF bootstrap failure clearly', async () => {
    respond([{}, 500]);
    await expect(authApi.getCsrfToken()).rejects.toThrow(/secure session/i);
  });
});
