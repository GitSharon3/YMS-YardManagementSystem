import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Authentication Context - React Hooks & Context API
 * 
 * Demonstrates:
 * - useState: State management for user, token, loading
 * - useEffect: Auth verification on mount
 * - useMemo: Performance optimization
 * - useContext: Global state access
 */

import * as authApi from '../api/auth';
import { clearAccessToken, getAccessToken, setAccessToken } from './token';

export type AuthState = {
  user: authApi.UserDto | null;
  accessToken: string | null;
  loading: boolean;
};

type AuthContextValue = AuthState & {
  login: (identifier: string, password: string, remember: boolean) => Promise<void>;
  verifyTwoFactor: (userId: string, code: string, remember: boolean) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** AuthProvider - Uses React Hooks for state management */
export function AuthProvider({ children }: { children: ReactNode }) {
  // useState hooks for local state
  const [user, setUser] = useState<authApi.UserDto | null>(null);
  const [accessToken, setToken] = useState<string | null>(() => getAccessToken());
  const [loading, setLoading] = useState<boolean>(true);

  async function refreshMe() {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setToken(null);
      return;
    }

    try {
      const a = await authApi.me();
      setUser(a);
      setToken(token);
    } catch {
      clearAccessToken();
      setUser(null);
      setToken(null);
    }
  }

  // useEffect - runs on component mount
  useEffect(() => {
    setLoading(true);
    void refreshMe().finally(() => setLoading(false));
  }, []);

  async function login(identifier: string, password: string, remember: boolean) {
    const res = await authApi.login({ identifier, password });
    
    // Check if 2FA is required by checking for requiresTwoFactor property
    const response = res as unknown as Record<string, unknown>;
    if (response.requiresTwoFactor === true) {
      // Store pending 2FA state in session storage for the verification step
      sessionStorage.setItem('2fa_pending', JSON.stringify({
        userId: response.userId as string,
        remember,
      }));
      // Throw a specific error that the login page can catch to show 2FA input
      throw new Error('2FA_REQUIRED');
    }
    
    // Normal login without 2FA
    const loginRes = res as authApi.LoginResponse;
    setAccessToken(loginRes.accessToken, remember);
    setToken(loginRes.accessToken);
    setUser(loginRes.user);
  }

  async function verifyTwoFactor(userId: string, code: string, remember: boolean) {
    const res = await authApi.verifyTwoFactor({ userId, code });
    setAccessToken(res.accessToken, remember);
    setToken(res.accessToken);
    setUser(res.user);
    sessionStorage.removeItem('2fa_pending');
  }

  function logout() {
    clearAccessToken();
    setToken(null);
    setUser(null);
    sessionStorage.removeItem('2fa_pending');
  }

  // useMemo - optimizes context value recreation
  const value = useMemo<AuthContextValue>(
    () => ({ user, accessToken, loading, login, verifyTwoFactor, logout, refreshMe }),
    [user, accessToken, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  // useContext - provides global access to auth state
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
