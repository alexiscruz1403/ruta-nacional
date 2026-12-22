'use client';

import {
  type AuthSession,
  type AuthUser,
  type LoginInput,
  type RegisterInput,
} from '@boleteria/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  OfflineError,
  api,
  onSessionChange,
  refreshSession,
  isNetworkError,
  setAccessToken,
} from '@/lib/api-client';
import { connection } from '@/lib/offline/online';
import { clearSavedQueries } from '@/lib/offline/query-cache';
import { clearSavedPurchases } from '@/lib/offline/saved-ticket';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: Status;
  user: AuthUser | null;
  login(input: LoginInput): Promise<AuthUser>;
  register(input: RegisterInput): Promise<AuthUser>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Last user signed in on this device (no token, only who it was), so the app opens without
 * signal and shows what it saved.
 */
const LAST_USER = 'boleteria:last-user';
/** The same, from when only the driver app worked without signal. */
const LAST_DRIVER = 'boleteria:last-driver';
/** Signed out without signal: the API still has to close the session. */
const SIGNED_OUT = 'boleteria:signed-out';

/** localStorage, or nothing when it is blocked: the app just needs signal to open. */
function storage<T>(access: (s: Storage) => T): T | null {
  try {
    return access(localStorage);
  } catch {
    return null;
  }
}

function rememberUser(user: AuthUser | null) {
  storage((s) => {
    s.removeItem(LAST_DRIVER);
    if (user) s.setItem(LAST_USER, JSON.stringify(user));
    else s.removeItem(LAST_USER);
  });
}

function lastUser(): AuthUser | null {
  return storage((s) => {
    const raw = s.getItem(LAST_USER) ?? s.getItem(LAST_DRIVER);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  });
}

const closeSession = () => api('/auth/logout', { method: 'POST', noRefresh: true });

/** The session of the cookie, or null. Rejects with OfflineError without signal. */
async function savedSession(): Promise<AuthSession | null> {
  if (storage((s) => s.getItem(SIGNED_OUT))) {
    await closeSession().catch((error: unknown) => {
      throw isNetworkError(error) ? new OfflineError() : error;
    });
    storage((s) => s.removeItem(SIGNED_OUT));
    return null;
  }
  // No session cookie: nothing to restore, skip the request.
  const hasSession = document.cookie.split('; ').some((c) => c.startsWith('bl_session='));
  return hasSession ? refreshSession() : null;
}

/** Restores the session from the refresh cookie on load and keeps it in sync. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  const apply = useCallback((session: AuthSession | null) => {
    setAccessToken(session?.accessToken ?? null);
    setUser(session?.user ?? null);
    setStatus(session ? 'authenticated' : 'anonymous');
    // The saved copy belongs to the session that ended.
    if (!session && lastUser()) void clearSavedQueries();
    rememberUser(session?.user ?? null);
  }, []);

  useEffect(() => {
    const off = onSessionChange(apply);
    let stopWaiting: (() => void) | null = null;
    const restore = () => {
      savedSession().then(apply, (error: unknown) => {
        if (!(error instanceof OfflineError)) return apply(null);
        // Without signal the app opens with the saved data; the session is confirmed (or
        // closed) as soon as the connection is back.
        const last = lastUser();
        setUser(last);
        setStatus(last ? 'authenticated' : 'anonymous');
        stopWaiting ??= connection().subscribe(() => {
          if (!connection().online) return;
          stopWaiting?.();
          stopWaiting = null;
          restore();
        });
      });
    };
    restore();
    return () => {
      off();
      stopWaiting?.();
    };
  }, [apply]);

  const login = useCallback(
    async (input: LoginInput) => {
      const session = await api<AuthSession>('/auth/login', {
        method: 'POST',
        json: input,
        noRefresh: true,
      });
      storage((s) => s.removeItem(SIGNED_OUT));
      apply(session);
      return session.user;
    },
    [apply],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const session = await api<AuthSession>('/auth/register', {
        method: 'POST',
        json: input,
        noRefresh: true,
      });
      storage((s) => s.removeItem(SIGNED_OUT));
      apply(session);
      return session.user;
    },
    [apply],
  );

  const logout = useCallback(async () => {
    await closeSession().catch((error: unknown) => {
      if (!isNetworkError(error)) return;
      storage((s) => s.setItem(SIGNED_OUT, '1'));
      // Closed on the server when the connection is back, or on the next load.
      const stop = connection().subscribe(() => {
        if (!connection().online) return;
        stop();
        if (storage((s) => s.getItem(SIGNED_OUT))) void savedSession().catch(() => undefined);
      });
    });
    apply(null);
    queryClient.clear();
    // What was saved belongs to the session (the driver's queue stays: it is per driver).
    await Promise.all([clearSavedQueries(), clearSavedPurchases()]);
  }, [apply, queryClient]);

  const value = useMemo(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
