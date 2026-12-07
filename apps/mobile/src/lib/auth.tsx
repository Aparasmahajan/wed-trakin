import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { AuthTokensDTO, UserDTO } from '@shaadi/core';
import { configureAuth, get, post, setTokens, type Tokens } from './api';
import { storage } from './storage';
import { queryClient } from './query';

const TOKEN_KEY = 'shaadi.token';
const REFRESH_KEY = 'shaadi.refresh';

/** Shown in "Logged-in devices" */
const deviceLabel = () => (Platform.OS === 'web' ? 'Web browser' : (Constants.deviceName ?? (Platform.OS === 'android' ? 'Android phone' : 'Phone')));

interface AuthState {
  ready: boolean;
  user: UserDTO | null;
  requestOtp: (phone: string) => Promise<{ devCode?: string }>;
  verifyOtp: (phone: string, code: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Ends every other session of this account; returns how many */
  logoutOthers: () => Promise<number>;
}

const AuthCtx = createContext<AuthState | null>(null);

async function saveTokens(t: Tokens | null) {
  if (t) {
    await storage.set(TOKEN_KEY, t.token);
    await storage.set(REFRESH_KEY, t.refreshToken);
  } else {
    await storage.remove(TOKEN_KEY);
    await storage.remove(REFRESH_KEY);
  }
}

async function readTokens(): Promise<Tokens | null> {
  const [token, refreshToken] = await Promise.all([storage.get(TOKEN_KEY), storage.get(REFRESH_KEY)]);
  // Logins from before refresh tokens existed have no refresh token: they log in again
  return token && refreshToken ? { token, refreshToken } : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserDTO | null>(null);

  /** Forget this device's login (the server side is handled by the caller). */
  const clearLocal = useCallback(async () => {
    setTokens(null);
    setUser(null);
    queryClient.clear();
    await saveTokens(null);
  }, []);

  const logout = useCallback(async () => {
    // End the session on the server too, so the saved tokens are worthless
    await post('/auth/logout').catch(() => {});
    await clearLocal();
  }, [clearLocal]);

  useEffect(() => {
    configureAuth({ persist: (t) => void saveTokens(t), readSaved: readTokens, onLoggedOut: () => void clearLocal() });
    (async () => {
      const t = await readTokens();
      if (t) {
        setTokens(t);
        try {
          setUser(await get<UserDTO>('/me'));
        } catch {
          // Offline: keep the tokens and try again next launch; logged out: already cleared
          setTokens(null);
        }
      } else {
        await saveTokens(null);
      }
      setReady(true);
    })();
  }, [clearLocal]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      requestOtp: (phone) => post<{ devCode?: string }>('/auth/otp', { phone }),
      verifyOtp: async (phone, code, name) => {
        const r = await post<AuthTokensDTO & { user: UserDTO }>('/auth/verify', { phone, code, name: name || undefined, device: deviceLabel() });
        const t = { token: r.token, refreshToken: r.refreshToken };
        setTokens(t);
        await saveTokens(t);
        setUser(r.user);
      },
      logout,
      logoutOthers: async () => (await post<{ loggedOut: number }>('/auth/logout-others')).loggedOut,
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
