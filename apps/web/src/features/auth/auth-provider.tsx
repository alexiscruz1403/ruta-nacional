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
  setAccessToken,
} from '@/lib/api-client';
import { clearDriverQueries } from '@/lib/offline/driver-cache';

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
 * Last driver signed in on this device (no token, only who it was), so the driver app opens
 * without signal. Other roles need the API anyway.
 */
const LAST_DRIVER = 'boleteria:last-driver';

function rememberDriver(user: AuthUser | null) {
  try {
    if (user?.role === 'DRIVER') localStorage.setItem(LAST_DRIVER, JSON.stringify(user));
    else localStorage.removeItem(LAST_DRIVER);
  } catch {
    // Storage blocked: the app just needs signal to open.
  }
}

function lastDriver(): AuthUser | null {
  try {
    const raw = localStorage.getItem(LAST_DRIVER);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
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
    rememberDriver(session?.user ?? null);
  }, []);

  useEffect(() => {
    const off = onSessionChange(apply);
    let waiting: (() => void) | null = null;
    const restore = () => {
      // No session cookie: nothing to restore, skip the request.
      const hasSession = document.cookie.split('; ').some((c) => c.startsWith('bl_session='));
      (hasSession ? refreshSession() : Promise.resolve(null)).then(apply, (error: unknown) => {
        const driver = error instanceof OfflineError ? lastDriver() : null;
        if (!driver) return apply(null);
        // Without signal the driver keeps working with the saved data; the session is
        // confirmed (or closed) as soon as the connection is back.
        setUser(driver);
        setStatus('authenticated');
        if (!waiting) {
          waiting = () => {
            window.removeEventListener('online', waiting!);
            waiting = null;
            restore();
          };
          window.addEventListener('online', waiting);
        }
      });
    };
    restore();
    return () => {
      off();
      if (waiting) window.removeEventListener('online', waiting);
    };
  }, [apply]);

  const login = useCallback(
    async (input: LoginInput) => {
      const session = await api<AuthSession>('/auth/login', {
        method: 'POST',
        json: input,
        noRefresh: true,
      });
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
      apply(session);
      return session.user;
    },
    [apply],
  );

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST', noRefresh: true }).catch(() => undefined);
    apply(null);
    queryClient.clear();
    // The driver's saved copy belongs to the session (the queue stays: it is per driver).
    await clearDriverQueries();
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
