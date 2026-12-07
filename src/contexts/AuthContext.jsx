import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as authApi from '../services/authApi';

/**
 * @typedef {import('../services/authApi').User} User
 * @typedef {{ type: 'success' | 'error' | 'info', text: string, id: number }} Notice
 * @typedef {{
 *   user: User | null,
 *   status: 'checking' | 'ready',
 *   isAuthenticated: boolean,
 *   expiresAt: number | null,
 *   notice: Notice | null,
 *   login: (email: string, password: string) => Promise<User>,
 *   register: (values: { name: string, email: string, password: string, role: string }) => Promise<User>,
 *   logout: () => Promise<void>,
 *   showNotice: (type: Notice['type'], text: string) => void,
 *   dismissNotice: () => void,
 * }} AuthContextValue
 */

// Keys the MVP used to keep accounts/passwords in localStorage. Removed on load.
const LEGACY_KEYS = ['gymlog.users', 'gymlog.session'];

/** @type {import('react').Context<AuthContextValue | null>} */
const AuthContext = createContext(null);

export const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please log in again.';

/**
 * Holds who is logged in. The JWT itself stays in an HttpOnly cookie managed by
 * the server; this context only keeps the public user info and the expiry time.
 * @param {{ children: import('react').ReactNode }} props
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(/** @type {User | null} */ (null));
  const [expiresAt, setExpiresAt] = useState(/** @type {number | null} */ (null));
  const [status, setStatus] = useState(/** @type {'checking' | 'ready'} */ ('checking'));
  const [notice, setNotice] = useState(/** @type {Notice | null} */ (null));
  const noticeId = useRef(0);

  const showNotice = useCallback((type, text) => {
    noticeId.current += 1;
    setNotice({ type, text, id: noticeId.current });
  }, []);
  const dismissNotice = useCallback(() => setNotice(null), []);

  const applySession = useCallback((session) => {
    setUser(session ? session.user : null);
    setExpiresAt(session ? session.expiresAt : null);
  }, []);

  const expireSession = useCallback(
    (message = SESSION_EXPIRED_MESSAGE) => {
      applySession(null);
      showNotice('error', message);
    },
    [applySession, showNotice]
  );

  // On first load: clean up insecure MVP storage and restore the session from the cookie.
  useEffect(() => {
    let cancelled = false;
    try {
      LEGACY_KEYS.forEach((key) => window.localStorage.removeItem(key));
    } catch {
      // storage unavailable — nothing to clean
    }
    authApi
      .fetchSession()
      .then((session) => {
        if (!cancelled) applySession(session);
      })
      .catch(() => {
        if (!cancelled) applySession(null);
      })
      .finally(() => {
        if (!cancelled) setStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, [applySession]);

  // Any protected API call that returns 401 logs the user out with a message.
  useEffect(() => {
    const unsubscribe = authApi.onUnauthorized((message) => expireSession(message));
    return () => {
      unsubscribe();
    };
  }, [expireSession]);

  // Log out automatically the moment the token expires.
  useEffect(() => {
    if (!user || !expiresAt) return undefined;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      expireSession();
      return undefined;
    }
    // setTimeout can't wait longer than ~24.8 days; tokens here last hours.
    const timer = window.setTimeout(() => expireSession(), Math.min(remaining, 2 ** 31 - 1));
    return () => window.clearTimeout(timer);
  }, [user, expiresAt, expireSession]);

  const login = useCallback(
    async (email, password) => {
      const session = await authApi.login(email.trim(), password);
      applySession(session);
      showNotice('success', `Welcome back, ${session.user.name.split(' ')[0]}!`);
      return session.user;
    },
    [applySession, showNotice]
  );

  const register = useCallback(
    async ({ name, email, password, role }) => {
      const session = await authApi.register({ name: name.trim(), email: email.trim(), password, role });
      applySession(session);
      showNotice('success', `Account created. Welcome to GymLog, ${session.user.name.split(' ')[0]}!`);
      return session.user;
    },
    [applySession, showNotice]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Even if the network call fails, forget the user locally.
    }
    applySession(null);
    showNotice('info', 'You have been logged out.');
  }, [applySession, showNotice]);

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: Boolean(user),
      expiresAt,
      notice,
      login,
      register,
      logout,
      showNotice,
      dismissNotice,
    }),
    [user, status, expiresAt, notice, login, register, logout, showNotice, dismissNotice]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** @returns {AuthContextValue} */
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside an AuthProvider');
  return context;
}
