import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UserDTO } from '@shaadi/core';
import { get, post, setOnUnauthorized, setToken } from './api';
import { storage } from './storage';
import { queryClient } from './query';

const TOKEN_KEY = 'shaadi.token';

interface AuthState {
  ready: boolean;
  user: UserDTO | null;
  requestOtp: (phone: string) => Promise<{ devCode?: string }>;
  verifyOtp: (phone: string, code: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserDTO | null>(null);

  const logout = useCallback(async () => {
    setToken(null);
    setUser(null);
    queryClient.clear();
    await storage.remove(TOKEN_KEY);
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => void logout());
    (async () => {
      const t = await storage.get(TOKEN_KEY);
      if (t) {
        setToken(t);
        try {
          setUser(await get<UserDTO>('/me'));
        } catch {
          setToken(null);
        }
      }
      setReady(true);
    })();
  }, [logout]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      requestOtp: (phone) => post<{ devCode?: string }>('/auth/otp', { phone }),
      verifyOtp: async (phone, code, name) => {
        const r = await post<{ token: string; user: UserDTO }>('/auth/verify', { phone, code, name: name || undefined });
        setToken(r.token);
        await storage.set(TOKEN_KEY, r.token);
        setUser(r.user);
      },
      logout,
    }),
    [ready, user, logout],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
