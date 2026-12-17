import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Locale, UserProfile, UserRole } from '../types/database';
import { useSupabase } from './SupabaseContext';
import { isRecoveryAccessToken } from '../lib/auth-client';
import {
  changeCurrentUserPassword,
  loginUser,
  logoutUser,
  registerUser,
  restoreUserSession,
  saveNewPasswordFromRecovery,
  sendPasswordResetEmail,
  startPreviewRoleSession,
  updateUserProfile,
  type RegisterUserResult,
} from '../services/authService';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isLoading: boolean;
  isSessionRestoring: boolean;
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
  }) => Promise<RegisterUserResult>;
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
  requestPasswordReset: (
    email: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  updatePasswordWithRecovery: (
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  setSessionDirect: (nextToken: string, nextUser: UserProfile) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Provides the current logged-in user and authentication actions to the entire React app.
// The heavy API and Supabase logic lives in src/services/authService.ts to keep this file simple.
export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Keep the auth token in React memory (never localStorage) for better security against XSS
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSessionRestoring, setIsSessionRestoring] = useState(true);
  const inFlightRef = useRef(false);
  const lastRestoredKeyRef = useRef<string | null>(null);

  const {
    client: supabaseClient,
    isConfigured: isSupabaseConfigured,
    session: supabaseSession,
    isInitializing: isSupabaseInitializing,
    isPasswordRecovery,
    clearPasswordRecovery,
  } = useSupabase();

  // Restore active login session when the page loads (unless the user is in password-recovery mode)
  useEffect(() => {
    if (isSupabaseInitializing) return;

    if (isPasswordRecovery || isRecoveryAccessToken(supabaseSession?.access_token)) {
      lastRestoredKeyRef.current = 'recovery';
      setUser(null);
      setToken(null);
      setIsSessionRestoring(false);
      return;
    }

    const restoreKey = supabaseSession?.access_token
      ? `sb:${supabaseSession.access_token}`
      : 'cookie';
    if (lastRestoredKeyRef.current === restoreKey) return;
    lastRestoredKeyRef.current = restoreKey;

    let active = true;
    restoreUserSession(supabaseClient, supabaseSession)
      .then((restored) => {
        if (!active) return;
        setUser(restored.user);
        setToken(restored.token);
      })
      .finally(() => {
        if (active) setIsSessionRestoring(false);
      });

    return () => {
      active = false;
    };
  }, [isPasswordRecovery, isSupabaseInitializing, supabaseClient, supabaseSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A sign-in request is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      try {
        const result = await loginUser(email, password, supabaseClient, isSupabaseConfigured);
        if (result.ok && result.user) {
          if (result.token) lastRestoredKeyRef.current = `sb:${result.token}`;
          setUser(result.user);
          setToken(result.token || null);
        }
        return result;
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [isSupabaseConfigured, supabaseClient]
  );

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
    }): Promise<RegisterUserResult> => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A registration request is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      try {
        const result = await registerUser(input, supabaseClient, isSupabaseConfigured);
        if (result.ok && result.user) {
          if (result.token) lastRestoredKeyRef.current = `sb:${result.token}`;
          setUser(result.user);
          setToken(result.token || null);
        }
        return result;
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [isSupabaseConfigured, supabaseClient]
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
      setIsLoading(true);
      try {
        const result = await updateUserProfile(input, user, token, supabaseClient);
        if (result.ok && result.user) {
          setUser(result.user);
        }
        return result;
      } finally {
        setIsLoading(false);
      }
    },
    [supabaseClient, token, user]
  );

  const startPreviewSession = useCallback(async (role: UserRole) => {
    if (inFlightRef.current) {
      return { ok: false, error: 'Another authentication request is in progress.' };
    }
    inFlightRef.current = true;
    setIsLoading(true);
    try {
      const result = await startPreviewRoleSession(role);
      if (result.ok && result.user) {
        setUser(result.user);
        setToken(result.token || null);
      }
      return result;
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }, []);

  const setSessionDirect = useCallback((nextToken: string, nextUser: UserProfile) => {
    lastRestoredKeyRef.current = `sb:${nextToken}`;
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    setToken(null);
    clearPasswordRecovery();
    await logoutUser(supabaseClient);
  }, [clearPasswordRecovery, supabaseClient]);

  const requestPasswordReset = useCallback(
    async (email: string) => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A request is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      try {
        return await sendPasswordResetEmail(email, supabaseClient, isSupabaseConfigured);
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [isSupabaseConfigured, supabaseClient]
  );

  const updatePasswordWithRecovery = useCallback(
    async (newPassword: string) => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A password update is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      try {
        const result = await saveNewPasswordFromRecovery(
          newPassword,
          isPasswordRecovery,
          supabaseClient,
          isSupabaseConfigured
        );
        if (result.ok) {
          setUser(null);
          setToken(null);
          clearPasswordRecovery();
        }
        return result;
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [clearPasswordRecovery, isPasswordRecovery, isSupabaseConfigured, supabaseClient]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A password update is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      try {
        const result = await changeCurrentUserPassword(
          currentPassword,
          newPassword,
          user,
          token,
          supabaseClient,
          isSupabaseConfigured
        );
        if (result.ok && result.token) {
          setToken(result.token);
        }
        return result;
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [isSupabaseConfigured, supabaseClient, token, user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isSessionRestoring,
        login,
        register,
        updateProfile,
        startPreviewSession,
        requestPasswordReset,
        updatePasswordWithRecovery,
        changePassword,
        setSessionDirect,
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
