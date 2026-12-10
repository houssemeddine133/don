import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { AccountStatus, Locale, UserProfile, UserRole } from '../types/database';
import { useSupabase } from './SupabaseContext';
import { getSupabaseProjectHost } from '../lib/supabase';
import { INITIAL_SUPER_ADMIN_EMAIL, normalizeEmail } from '../lib/admin-rbac';
import {
  classifyNetworkFailure,
  fetchWithTimeout,
  mapSupabaseAuthError,
  parseJsonSafely,
} from '../lib/auth-client';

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
  setSessionDirect: (nextToken: string, nextUser: UserProfile) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isGatewayUnavailableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function buildProfileFromSupabaseUser(
  supaUser: SupabaseUser,
  profileRow?: Record<string, unknown> | null
): UserProfile {
  const email = normalizeEmail(supaUser.email || '');
  const meta = (supaUser.user_metadata || {}) as Record<string, unknown>;
  const isOwner = email === normalizeEmail(INITIAL_SUPER_ADMIN_EMAIL);
  const rawRole = String(profileRow?.role || meta.role || 'donor');
  const safeFallbackRole: UserRole =
    isOwner
      ? 'super_admin'
      : rawRole === 'organizer' || rawRole === 'beneficiary' || rawRole === 'donor'
        ? rawRole
        : 'donor';

  const preferredLocaleRaw = String(profileRow?.preferred_locale || meta.preferred_locale || 'ar');
  const preferredLocale: Locale =
    preferredLocaleRaw === 'fr' || preferredLocaleRaw === 'en' ? preferredLocaleRaw : 'ar';

  return {
    id: supaUser.id,
    email,
    role: safeFallbackRole,
    isPlatformOwner: isOwner,
    fullName: String(profileRow?.full_name || meta.full_name || email),
    wilaya: profileRow?.wilaya
      ? String(profileRow.wilaya)
      : meta.wilaya
        ? String(meta.wilaya)
        : null,
    country: String(profileRow?.country || meta.country || 'Algeria'),
    preferredLocale,
    organizerApproved:
      profileRow?.organizer_approved !== undefined
        ? Boolean(profileRow.organizer_approved)
        : safeFallbackRole !== 'organizer',
    accountStatus: (profileRow?.account_status as AccountStatus) || 'active',
    createdAt: String(profileRow?.created_at || supaUser.created_at || new Date().toISOString()),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Token kept strictly in React memory + HttpOnly server cookie (never localStorage)
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSessionRestoring, setIsSessionRestoring] = useState(true);
  const inFlightRef = useRef(false);
  const restoredOnceRef = useRef(false);

  const {
    client: supabaseClient,
    isConfigured: isSupabaseConfigured,
    session: supabaseSession,
    isInitializing: isSupabaseInitializing,
  } = useSupabase();

  // Restore active session from HttpOnly server cookie or Supabase session on mount
  useEffect(() => {
    if (isSupabaseInitializing || restoredOnceRef.current) {
      return;
    }
    restoredOnceRef.current = true;
    let active = true;

    async function restoreSession() {
      try {
        const headers: Record<string, string> = {
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (supabaseSession?.access_token) {
          headers.Authorization = `Bearer ${supabaseSession.access_token}`;
        }

        const res = await fetchWithTimeout('/api/auth/session', {
          method: 'GET',
          headers,
        });

        if (res.ok) {
          const { data } = await parseJsonSafely<{ token?: string; user?: UserProfile | null }>(res);
          if (active && data?.user) {
            setUser(data.user);
            setToken(data.token || supabaseSession?.access_token || null);
            return;
          }
        }

        // If backend is temporarily unreachable but Supabase browser session exists, keep user signed in
        if (!res.ok && isGatewayUnavailableStatus(res.status) && supabaseSession?.user && active) {
          setUser(buildProfileFromSupabaseUser(supabaseSession.user));
          setToken(supabaseSession.access_token);
        }
      } catch {
        if (supabaseSession?.user && active) {
          setUser(buildProfileFromSupabaseUser(supabaseSession.user));
          setToken(supabaseSession.access_token);
        }
      } finally {
        if (active) {
          setIsSessionRestoring(false);
        }
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, [isSupabaseInitializing, supabaseSession]);

  const tryDirectSupabaseLogin = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: boolean; error?: string; user?: UserProfile } | null> => {
      if (!isSupabaseConfigured || !supabaseClient) {
        return null;
      }

      const supabaseHost = getSupabaseProjectHost();
      try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email: normalizeEmail(email),
          password,
        });

        if (error) {
          return { ok: false, error: mapSupabaseAuthError(error, supabaseHost) };
        }
        if (!data.user || !data.session) {
          return { ok: false, error: 'Invalid email or password.' };
        }

        let profileRow: Record<string, unknown> | null = null;
        try {
          const { data: prof } = await supabaseClient
            .from('profiles')
            .select(
              'role, full_name, wilaya, country, preferred_locale, organizer_approved, account_status, created_at'
            )
            .eq('id', data.user.id)
            .maybeSingle();
          profileRow = prof as Record<string, unknown> | null;
        } catch {
          profileRow = null;
        }

        if (profileRow?.account_status === 'suspended') {
          await supabaseClient.auth.signOut().catch(() => {});
          return { ok: false, error: 'This account has been suspended by an administrator.' };
        }

        const profile = buildProfileFromSupabaseUser(data.user, profileRow);
        setUser(profile);
        setToken(data.session.access_token);
        return { ok: true, user: profile };
      } catch (err) {
        return {
          ok: false,
          error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
        };
      }
    },
    [isSupabaseConfigured, supabaseClient]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A sign-in request is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      const supabaseHost = isSupabaseConfigured ? getSupabaseProjectHost() : null;

      try {
        const res = await fetchWithTimeout('/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ email, password }),
        });

        const { data, nonJsonError } = await parseJsonSafely<{
          token?: string;
          refreshToken?: string;
          user?: UserProfile;
          error?: string;
        }>(res);

        if (res.ok && data?.user) {
          setUser(data.user);
          setToken(data.token || null);
          if (supabaseClient && data.token && data.refreshToken) {
            await supabaseClient.auth
              .setSession({
                access_token: data.token,
                refresh_token: data.refreshToken,
              })
              .catch(() => {});
          }
          return { ok: true, user: data.user };
        }

        // Only fall back to direct browser Supabase Auth if backend proxy is unavailable (502/503/504)
        if (isGatewayUnavailableStatus(res.status)) {
          const direct = await tryDirectSupabaseLogin(email, password);
          if (direct) return direct;
        }

        return {
          ok: false,
          error: data?.error || nonJsonError || 'Invalid email or password.',
        };
      } catch (err) {
        const direct = await tryDirectSupabaseLogin(email, password);
        if (direct) return direct;

        return {
          ok: false,
          error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
        };
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [isSupabaseConfigured, supabaseClient, tryDirectSupabaseLogin]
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
    }) => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A registration request is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      const supabaseHost = isSupabaseConfigured ? getSupabaseProjectHost() : null;

      try {
        const res = await fetchWithTimeout('/api/auth/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify(input),
        });

        const { data, nonJsonError } = await parseJsonSafely<{
          token?: string;
          refreshToken?: string;
          user?: UserProfile;
          error?: string;
        }>(res);

        if (res.ok && data?.user) {
          setUser(data.user);
          setToken(data.token || null);
          if (supabaseClient && data.token && data.refreshToken) {
            await supabaseClient.auth
              .setSession({
                access_token: data.token,
                refresh_token: data.refreshToken,
              })
              .catch(() => {});
          }
          return { ok: true, user: data.user };
        }

        if (isGatewayUnavailableStatus(res.status) && isSupabaseConfigured && supabaseClient) {
          const { data: signUpData, error: signUpError } = await supabaseClient.auth.signUp({
            email: normalizeEmail(input.email),
            password: input.password,
            options: {
              emailRedirectTo:
                typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined,
              data: {
                full_name: input.fullName,
                role: input.role,
                wilaya: input.wilaya,
                country: input.country || 'Algeria',
                preferred_locale: input.preferredLocale,
              },
            },
          });

          if (signUpError) {
            return { ok: false, error: mapSupabaseAuthError(signUpError, supabaseHost) };
          }
          if (signUpData.user && signUpData.session) {
            const profile = buildProfileFromSupabaseUser(signUpData.user);
            setUser(profile);
            setToken(signUpData.session.access_token);
            return { ok: true, user: profile };
          }
          return {
            ok: false,
            error: 'Account created. Please check your email inbox to confirm your address before signing in.',
          };
        }

        return {
          ok: false,
          error: data?.error || nonJsonError || 'Registration failed.',
        };
      } catch (err) {
        return {
          ok: false,
          error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
        };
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
      if (!user && !token) return { ok: false, error: 'Not authenticated' };
      setIsLoading(true);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetchWithTimeout('/api/profile', {
          method: 'PATCH',
          headers,
          body: JSON.stringify(input),
        });
        const { data, nonJsonError } = await parseJsonSafely<{ user?: UserProfile; error?: string }>(
          res
        );
        if (!res.ok || !data?.user) {
          return { ok: false, error: data?.error || nonJsonError || 'Unable to update profile' };
        }
        setUser(data.user);
        return { ok: true, user: data.user };
      } catch (err) {
        return {
          ok: false,
          error: classifyNetworkFailure(err, isBrowserOffline()),
        };
      } finally {
        setIsLoading(false);
      }
    },
    [token, user]
  );

  const startPreviewSession = useCallback(async (role: UserRole) => {
    if (inFlightRef.current) {
      return { ok: false, error: 'Another authentication request is in progress.' };
    }
    inFlightRef.current = true;
    setIsLoading(true);
    try {
      const res = await fetchWithTimeout('/api/auth/preview-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ role }),
      });
      const { data, nonJsonError } = await parseJsonSafely<{
        token?: string;
        user?: UserProfile;
        error?: string;
      }>(res);
      if (!res.ok || !data?.user) {
        return { ok: false, error: data?.error || nonJsonError || 'Preview unavailable' };
      }
      setUser(data.user);
      setToken(data.token || null);
      return { ok: true, user: data.user };
    } catch (err) {
      return {
        ok: false,
        error: classifyNetworkFailure(err, isBrowserOffline()),
      };
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }, []);

  const setSessionDirect = useCallback((nextToken: string, nextUser: UserProfile) => {
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    setToken(null);
    await Promise.allSettled([
      fetchWithTimeout('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      }),
      supabaseClient ? supabaseClient.auth.signOut() : Promise.resolve(),
    ]);
  }, [supabaseClient]);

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
