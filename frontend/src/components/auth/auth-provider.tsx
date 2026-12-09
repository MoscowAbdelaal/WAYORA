'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { getCurrentUser, login as loginRequest, logout as logoutRequest } from '../../lib/api/auth';
import type { AuthUser, LoginInput } from '../../lib/api/auth';

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  loginRedirectPending: boolean;
  clearLoginRedirectPending: () => void;
  refresh: () => Promise<AuthUser | null>;
  login: (input: LoginInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginRedirectPending, setLoginRedirectPending] = useState(false);

  async function refresh() {
    try {
      const current = await getCurrentUser();
      setUser(current);
      return current;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Session restoration is the one intentional state synchronization on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, []);

  async function login(input: LoginInput) {
    const current = await loginRequest(input);
    setUser(current);
    setLoginRedirectPending(true);
    setLoading(false);
    return current;
  }

  async function logout() {
    try {
      await logoutRequest();
    } finally {
      setUser(null);
      setLoginRedirectPending(false);
    }
  }

  const value = useMemo(() => ({
    user,
    loading,
    loginRedirectPending,
    clearLoginRedirectPending: () => setLoginRedirectPending(false),
    refresh,
    login,
    logout,
  }), [user, loading, loginRedirectPending]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
