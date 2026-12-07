import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, SESSION_EXPIRED_MESSAGE, useAuth } from './AuthContext';
import * as authApi from '../services/authApi';
import { COACH, MEMBER, mockAuth, sessionFor } from '../test/utils';

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;

async function renderAuth() {
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  return hook;
}

afterEach(() => {
  vi.useRealTimers();
  authApi.resetAuthClient();
});

describe('AuthContext', () => {
  it('starts in "checking" and resolves to logged out for guests', async () => {
    mockAuth(null);
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.status).toBe('checking');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('restores the session from the server cookie on load', async () => {
    mockAuth(MEMBER);
    const { result } = await renderAuth();
    expect(result.current.user).toEqual(MEMBER);
    expect(result.current.expiresAt).toBeGreaterThan(Date.now());
  });

  it('treats a failed session check as logged out', async () => {
    mockAuth(null).fetchSession.mockRejectedValue(new Error('offline'));
    const { result } = await renderAuth();
    expect(result.current.user).toBeNull();
  });

  it('removes the insecure MVP keys (plain-text users/passwords) from localStorage', async () => {
    window.localStorage.setItem('gymlog.users', JSON.stringify([{ password: 'plain' }]));
    window.localStorage.setItem('gymlog.session', '{}');
    window.localStorage.setItem('gymlog.workouts', '{"workouts":[],"drafts":{}}');
    mockAuth(null);
    await renderAuth();
    expect(window.localStorage.getItem('gymlog.users')).toBeNull();
    expect(window.localStorage.getItem('gymlog.session')).toBeNull();
    expect(window.localStorage.getItem('gymlog.workouts')).not.toBeNull();
  });

  it('logs in and shows a success notice', async () => {
    const spies = mockAuth(null);
    const { result } = await renderAuth();
    await act(() => result.current.login('  coach@gymlog.test ', 'coach123'));
    expect(spies.login).toHaveBeenCalledWith('coach@gymlog.test', 'coach123');
    expect(result.current.user).toEqual(COACH);
    expect(result.current.notice).toMatchObject({ type: 'success', text: 'Welcome back, Carlos!' });
  });

  it('propagates login errors without changing the user', async () => {
    mockAuth(null);
    const { result } = await renderAuth();
    await expect(act(() => result.current.login('member@gymlog.test', 'wrong'))).rejects.toThrow(
      'Invalid email or password'
    );
    expect(result.current.user).toBeNull();
  });

  it('registers and signs the new user in', async () => {
    const spies = mockAuth(null);
    const { result } = await renderAuth();
    await act(() =>
      result.current.register({ name: ' Sam Lee ', email: 'sam@x.co', password: 'abc12345', role: 'coach' })
    );
    expect(spies.register).toHaveBeenCalledWith({ name: 'Sam Lee', email: 'sam@x.co', password: 'abc12345', role: 'coach' });
    expect(result.current.user).toMatchObject({ email: 'sam@x.co', role: 'coach' });
    expect(result.current.notice.text).toMatch(/Account created/);
  });

  it('logs out, clearing the user even if the network call fails', async () => {
    const spies = mockAuth(MEMBER);
    spies.logout.mockRejectedValue(new Error('offline'));
    const { result } = await renderAuth();
    await act(() => result.current.logout());
    expect(result.current.user).toBeNull();
    expect(result.current.notice).toMatchObject({ type: 'info', text: 'You have been logged out.' });
  });

  it('logs the user out automatically when the token expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockAuth(null).fetchSession.mockResolvedValue(sessionFor(MEMBER, Date.now() + 60_000));
    const { result } = await renderAuth();
    expect(result.current.user).toEqual(MEMBER);

    act(() => {
      vi.advanceTimersByTime(60_001);
    });
    expect(result.current.user).toBeNull();
    expect(result.current.notice).toMatchObject({ type: 'error', text: SESSION_EXPIRED_MESSAGE });
  });

  it('expires immediately if the restored session is already past its expiry', async () => {
    mockAuth(null).fetchSession.mockResolvedValue(sessionFor(MEMBER, Date.now() - 1000));
    const { result } = await renderAuth();
    await waitFor(() => expect(result.current.user).toBeNull());
    expect(result.current.notice.text).toBe(SESSION_EXPIRED_MESSAGE);
  });

  it('logs out when any protected API call returns 401', async () => {
    mockAuth(COACH);
    const { result } = await renderAuth();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      /** @type {Response} */ ({ ok: false, status: 401, json: async () => ({ error: 'Token expired' }) })
    );
    // Use the real client for this call so the 401 listener fires.
    vi.mocked(authApi.fetchMembers).mockRestore();
    await act(async () => {
      await authApi.fetchMembers().catch(() => {});
    });
    expect(result.current.user).toBeNull();
    expect(result.current.notice).toMatchObject({ type: 'error', text: 'Token expired' });
  });

  it('dismisses notices', async () => {
    mockAuth(null);
    const { result } = await renderAuth();
    act(() => result.current.showNotice('info', 'Hello'));
    expect(result.current.notice.text).toBe('Hello');
    act(() => result.current.dismissNotice());
    expect(result.current.notice).toBeNull();
  });

  it('throws a helpful error when used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used inside an AuthProvider');
  });
});
