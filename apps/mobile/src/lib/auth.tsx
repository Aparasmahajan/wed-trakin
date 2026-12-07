import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { AuthTokensDTO, UserDTO } from '@shaadi/core';
import { ApiError, configureAuth, get, post, setTokens, type Tokens } from './api';
import { loadOutbox } from './offline';
import { storage } from './storage';
import { queryClient } from './query';

const TOKEN_KEY = 'shaadi.token';
const REFRESH_KEY = 'shaadi.refresh';
/** Last known user, so the app opens without internet */
const USER_KEY = 'shaadi.user';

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
    await storage.remove(USER_KEY);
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
        const cached = await storage.get(USER_KEY);
        if (cached) {
          // Open straight away (also offline); check with the server in the background
          setUser(JSON.parse(cached) as UserDTO);
          setReady(true);
        }
        try {
          const me = await get<UserDTO>('/me');
          setUser(me);
          await storage.set(USER_KEY, JSON.stringify(me));
        } catch (e) {
          // Offline: carry on with what we have. Logged out (401): already cleared.
          if ((e as ApiError).status !== 0 && !cached) setTokens(null);
        }
      } else {
        await saveTokens(null);
      }
      setReady(true);
    })();
  }, [clearLocal]);

  // Each account has its own offline outbox
  useEffect(() => {
    void loadOutbox(user?.id ?? null);
  }, [user?.id]);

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
        await storage.set(USER_KEY, JSON.stringify(r.user));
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
