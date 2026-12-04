import React, { createContext, useCallback, useContext, useState } from 'react';
import type { Locale, UserProfile, UserRole } from '../types/database';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isLoading: boolean;
  login: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; user?: UserProfile }>;
  register: (input: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    wilaya: string;
    country?: string;
    preferredLocale: Locale;
    acceptedPrivacy: boolean;
  }) => Promise<{ ok: boolean; error?: string; user?: UserProfile }>;
  updateProfile: (input: {
    fullName: string;
    wilaya: string;
    country: string;
    phone: string;
    bio: string;
    preferredLocale: Locale;
  }) => Promise<{ ok: boolean; error?: string; user?: UserProfile }>;
  startPreviewSession: (
    role: UserRole
  ) => Promise<{ ok: boolean; error?: string; user?: UserProfile }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Token kept strictly in React memory (never localStorage) per security best practices
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Authentication failed' };
      }
      setUser(data.user);
      setToken(data.token);
      return { ok: true, user: data.user as UserProfile };
    } catch {
      return { ok: false, error: 'Network error while signing in' };
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      role: UserRole;
      wilaya: string;
      country?: string;
      preferredLocale: Locale;
      acceptedPrivacy: boolean;
    }) => {
      setIsLoading(true);
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Registration failed' };
        }
        setUser(data.user);
        setToken(data.token);
        return { ok: true, user: data.user as UserProfile };
      } catch {
        return { ok: false, error: 'Network error while registering' };
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const updateProfile = useCallback(
    async (input: {
      fullName: string;
      wilaya: string;
      country: string;
      phone: string;
      bio: string;
      preferredLocale: Locale;
    }) => {
      if (!token) return { ok: false, error: 'Not authenticated' };
      setIsLoading(true);
      try {
        const res = await fetch('/api/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Unable to update profile' };
        }
        setUser(data.user);
        return { ok: true, user: data.user as UserProfile };
      } catch {
        return { ok: false, error: 'Network error while updating profile' };
      } finally {
        setIsLoading(false);
      }
    },
    [token]
  );

  const startPreviewSession = useCallback(async (role: UserRole) => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/preview-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Preview unavailable' };
      }
      setUser(data.user);
      setToken(data.token);
      return { ok: true, user: data.user as UserProfile };
    } catch {
      return { ok: false, error: 'Network error starting preview session' };
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        register,
        updateProfile,
        startPreviewSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
