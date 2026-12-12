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
import { api, onSessionChange, refreshSession, setAccessToken } from '@/lib/api-client';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: Status;
  user: AuthUser | null;
  login(input: LoginInput): Promise<AuthUser>;
  register(input: RegisterInput): Promise<AuthUser>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Restores the session from the refresh cookie on load and keeps it in sync. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  const apply = useCallback((session: AuthSession | null) => {
    setAccessToken(session?.accessToken ?? null);
    setUser(session?.user ?? null);
    setStatus(session ? 'authenticated' : 'anonymous');
  }, []);

  useEffect(() => {
    const off = onSessionChange(apply);
    // No session cookie: nothing to restore, skip the request.
    const hasSession = document.cookie.split('; ').some((c) => c.startsWith('bl_session='));
    void (hasSession ? refreshSession() : Promise.resolve(null)).then(apply);
    return () => {
      off();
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
