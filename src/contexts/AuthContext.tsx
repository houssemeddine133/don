import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type {
  AccountStatus,
  AdminPermission,
  AdminStaffRole,
  Locale,
  UserProfile,
  UserRole,
} from '../types/database';
import { useSupabase } from './SupabaseContext';
import { getConfiguredPublicSiteUrl, getSupabaseProjectHost } from '../lib/supabase';
import {
  ALL_ADMIN_PERMISSIONS,
  INITIAL_SUPER_ADMIN_EMAIL,
  normalizeEmail,
  sanitizePermissionsForRole,
} from '../lib/admin-rbac';
import {
  classifyNetworkFailure,
  fetchWithTimeout,
  isRecoveryAccessToken,
  isSupabaseDuplicateSignupUser,
  mapSupabaseAuthError,
  parseJsonSafely,
  resolvePasswordResetRedirectUrl,
} from '../lib/auth-client';

interface RegisterResult {
  ok: boolean;
  requiresEmailConfirmation?: boolean;
  message?: string;
  error?: string;
  user?: UserProfile;
}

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
  }) => Promise<RegisterResult>;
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
  setSessionDirect: (nextToken: string, nextUser: UserProfile) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isApiFallbackStatus(status: number): boolean {
  return status === 404 || status === 405 || status >= 502;
}

function buildProfileFromSupabaseUser(
  supaUser: SupabaseUser,
  profileRow?: Record<string, unknown> | null,
  adminRoleRow?: Record<string, unknown> | null
): UserProfile {
  const email = normalizeEmail(supaUser.email || '');
  const meta = (supaUser.user_metadata || {}) as Record<string, unknown>;
  const isOwner = email === normalizeEmail(INITIAL_SUPER_ADMIN_EMAIL);
  const rawMetaRole = String(meta.role || 'donor');
  const safeMetaRole: UserRole =
    rawMetaRole === 'organizer' || rawMetaRole === 'beneficiary' || rawMetaRole === 'donor'
      ? rawMetaRole
      : 'donor';

  let resolvedRole: UserRole = (profileRow?.role as UserRole) || safeMetaRole;
  let adminPermissions: AdminPermission[] | undefined;
  let isPlatformOwner = false;

  if (isOwner) {
    resolvedRole = 'super_admin';
    adminPermissions = [...ALL_ADMIN_PERMISSIONS];
    isPlatformOwner = true;
  } else if (adminRoleRow && adminRoleRow.is_active) {
    resolvedRole = (
      adminRoleRow.admin_role === 'super_admin' ? 'admin' : adminRoleRow.admin_role
    ) as AdminStaffRole;
    adminPermissions = sanitizePermissionsForRole(
      resolvedRole === 'moderator' ? 'moderator' : 'admin',
      Array.isArray(adminRoleRow.permissions) ? (adminRoleRow.permissions as string[]) : undefined
    );
  } else if (resolvedRole === 'super_admin') {
    resolvedRole = 'donor';
  }

  const preferredLocaleRaw = String(profileRow?.preferred_locale || meta.preferred_locale || 'ar');
  const preferredLocale: Locale =
    preferredLocaleRaw === 'fr' || preferredLocaleRaw === 'en' ? preferredLocaleRaw : 'ar';

  return {
    id: supaUser.id,
    email,
    role: resolvedRole,
    adminPermissions,
    isPlatformOwner,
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
        : resolvedRole !== 'organizer',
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
  const lastRestoredKeyRef = useRef<string | null>(null);

  const {
    client: supabaseClient,
    isConfigured: isSupabaseConfigured,
    session: supabaseSession,
    isInitializing: isSupabaseInitializing,
    isPasswordRecovery,
    clearPasswordRecovery,
  } = useSupabase();

  const fetchSupabaseProfileAndRole = useCallback(
    async (supaUser: SupabaseUser) => {
      let profileRow: Record<string, unknown> | null = null;
      let adminRoleRow: Record<string, unknown> | null = null;

      if (supabaseClient) {
        const [profRes, adminRes] = await Promise.allSettled([
          supabaseClient
            .from('profiles')
            .select(
              'role, full_name, wilaya, country, preferred_locale, organizer_approved, account_status, created_at'
            )
            .eq('id', supaUser.id)
            .maybeSingle(),
          supabaseClient
            .from('admin_roles')
            .select('admin_role, permissions, is_active')
            .eq('user_id', supaUser.id)
            .maybeSingle(),
        ]);

        if (profRes.status === 'fulfilled' && !profRes.value.error) {
          profileRow = (profRes.value.data as Record<string, unknown> | null) ?? null;
        }
        if (adminRes.status === 'fulfilled' && !adminRes.value.error) {
          adminRoleRow = (adminRes.value.data as Record<string, unknown> | null) ?? null;
        }
      }

      return { profileRow, adminRoleRow };
    },
    [supabaseClient]
  );

  // Restore active session from HttpOnly server cookie or Supabase session (never auto-login during password recovery)
  useEffect(() => {
    if (isSupabaseInitializing) {
      return;
    }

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
    if (lastRestoredKeyRef.current === restoreKey) {
      return;
    }
    lastRestoredKeyRef.current = restoreKey;
    let active = true;

    async function hydrateSupabaseFallbackProfile() {
      if (!supabaseSession?.user || !active) return;
      const { profileRow, adminRoleRow } = await fetchSupabaseProfileAndRole(supabaseSession.user);
      if (!active) return;

      if (profileRow?.account_status === 'suspended' || (adminRoleRow && adminRoleRow.is_active === false)) {
        await supabaseClient?.auth.signOut().catch(() => {});
        setUser(null);
        setToken(null);
        return;
      }

      setUser(buildProfileFromSupabaseUser(supabaseSession.user, profileRow, adminRoleRow));
      setToken(supabaseSession.access_token);
    }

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

        // Preserve valid browser Supabase sessions even if /api/auth/session returned { user: null }
        // (for instance when the serverless handler lacks server-side Supabase env vars or cookies expired).
        if (supabaseSession?.user && active) {
          await hydrateSupabaseFallbackProfile();
        } else if (res.ok && active) {
          setUser(null);
          setToken(null);
        }
      } catch {
        if (supabaseSession?.user && active) {
          await hydrateSupabaseFallbackProfile();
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
  }, [fetchSupabaseProfileAndRole, isPasswordRecovery, isSupabaseInitializing, supabaseClient, supabaseSession]);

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

        const { profileRow, adminRoleRow } = await fetchSupabaseProfileAndRole(data.user);

        if (profileRow?.account_status === 'suspended') {
          await supabaseClient.auth.signOut().catch(() => {});
          return { ok: false, error: 'This account has been suspended by an administrator.' };
        }
        if (adminRoleRow && adminRoleRow.is_active === false) {
          await supabaseClient.auth.signOut().catch(() => {});
          return {
            ok: false,
            error: 'This administrator account has been deactivated by the Super Admin.',
          };
        }

        const profile = buildProfileFromSupabaseUser(data.user, profileRow, adminRoleRow);
        lastRestoredKeyRef.current = `sb:${data.session.access_token}`;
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
    [fetchSupabaseProfileAndRole, isSupabaseConfigured, supabaseClient]
  );

  const tryDirectSupabaseSignup = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      role: UserRole;
      wilaya: string;
      country?: string;
      preferredLocale: Locale;
      acceptedPrivacy: boolean;
    }): Promise<RegisterResult | null> => {
      if (!isSupabaseConfigured || !supabaseClient) {
        return null;
      }

      const supabaseHost = getSupabaseProjectHost();
      const emailRedirectTo = resolvePasswordResetRedirectUrl(
        typeof window !== 'undefined' ? window.location.origin : undefined,
        getConfiguredPublicSiteUrl(),
        '/login'
      );

      try {
        const { data: signUpData, error: signUpError } = await supabaseClient.auth.signUp({
          email: normalizeEmail(input.email),
          password: input.password,
          options: {
            emailRedirectTo,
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
        if (!signUpData.user) {
          return { ok: false, error: 'Registration failed. Please try again.' };
        }
        if (isSupabaseDuplicateSignupUser(signUpData.user)) {
          return { ok: false, error: 'An account with this email already exists.' };
        }

        if (signUpData.session) {
          try {
            await supabaseClient.from('profiles').upsert(
              {
                id: signUpData.user.id,
                role: input.role,
                full_name: input.fullName,
                wilaya: input.wilaya,
                country: input.country || 'Algeria',
                preferred_locale: input.preferredLocale,
                organizer_approved: input.role !== 'organizer',
                account_status: input.role === 'organizer' ? 'pending_approval' : 'active',
              },
              { onConflict: 'id', ignoreDuplicates: true }
            );
          } catch {
            // Trigger 008 creates the profile if direct upsert is blocked by RLS
          }

          const profile = buildProfileFromSupabaseUser(signUpData.user);
          lastRestoredKeyRef.current = `sb:${signUpData.session.access_token}`;
          setUser(profile);
          setToken(signUpData.session.access_token);
          return { ok: true, user: profile };
        }

        return {
          ok: true,
          requiresEmailConfirmation: true,
          message:
            'Account created. Please check your email inbox and click the confirmation link before signing in.',
        };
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
          if (data.token && data.refreshToken) {
            lastRestoredKeyRef.current = `sb:${data.token}`;
          }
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

        // Fall back to direct browser Supabase Auth if backend proxy is unavailable
        if (isApiFallbackStatus(res.status)) {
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
    }): Promise<RegisterResult> => {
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
          requiresEmailConfirmation?: boolean;
          message?: string;
          user?: UserProfile | null;
          error?: string;
        }>(res);

        if (res.ok && data?.requiresEmailConfirmation) {
          return {
            ok: true,
            requiresEmailConfirmation: true,
            message:
              data.message ||
              'Account created. Please check your email inbox and click the confirmation link before signing in.',
          };
        }

        if (res.ok && data?.user) {
          if (data.token && data.refreshToken) {
            lastRestoredKeyRef.current = `sb:${data.token}`;
          }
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

        if (isApiFallbackStatus(res.status)) {
          const direct = await tryDirectSupabaseSignup(input);
          if (direct) return direct;
        }

        return {
          ok: false,
          error: data?.error || nonJsonError || 'Registration failed.',
        };
      } catch (err) {
        const direct = await tryDirectSupabaseSignup(input);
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
    [isSupabaseConfigured, supabaseClient, tryDirectSupabaseSignup]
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
    clearPasswordRecovery();
    await Promise.allSettled([
      fetchWithTimeout('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      }),
      supabaseClient ? supabaseClient.auth.signOut() : Promise.resolve(),
    ]);
  }, [clearPasswordRecovery, supabaseClient]);

  const requestPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; message?: string; error?: string }> => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A request is already in progress. Please wait.' };
      }
      inFlightRef.current = true;
      setIsLoading(true);
      const normalizedEmail = normalizeEmail(email);
      const supabaseHost = isSupabaseConfigured ? getSupabaseProjectHost() : null;

      try {
        if (isSupabaseConfigured && supabaseClient) {
          const redirectTo = resolvePasswordResetRedirectUrl(
            typeof window !== 'undefined' ? window.location.origin : undefined,
            getConfiguredPublicSiteUrl(),
            '/reset-password'
          );

          const { error } = await supabaseClient.auth.resetPasswordForEmail(normalizedEmail, {
            redirectTo,
          });

          if (error) {
            return { ok: false, error: mapSupabaseAuthError(error, supabaseHost) };
          }

          return {
            ok: true,
            message:
              'If an account is registered with this email address, a password recovery link has been sent. Please check your inbox and spam folder.',
          };
        }

        const res = await fetchWithTimeout('/api/auth/forgot-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ email: normalizedEmail }),
        });

        const { data, nonJsonError } = await parseJsonSafely<{
          ok?: boolean;
          message?: string;
          error?: string;
        }>(res);

        if (res.ok && data?.ok) {
          return {
            ok: true,
            message:
              data.message ||
              'If an account is registered with this email address, a password recovery link has been sent. Please check your inbox and spam folder.',
          };
        }

        return {
          ok: false,
          error:
            data?.error ||
            nonJsonError ||
            'Unable to send password recovery email right now.',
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

  const updatePasswordWithRecovery = useCallback(
    async (newPassword: string): Promise<{ ok: boolean; error?: string }> => {
      if (inFlightRef.current) {
        return { ok: false, error: 'A password update is already in progress. Please wait.' };
      }
      if (!isSupabaseConfigured || !supabaseClient) {
        return {
          ok: false,
          error: 'Password reset requires Supabase Authentication to be configured.',
        };
      }

      inFlightRef.current = true;
      setIsLoading(true);
      const supabaseHost = getSupabaseProjectHost();

      try {
        const { data: sessionData, error: sessionErr } = await supabaseClient.auth.getSession();
        const activeSession = sessionData.session;
        const hasValidRecoverySession = Boolean(
          activeSession && (isPasswordRecovery || isRecoveryAccessToken(activeSession.access_token))
        );

        if (sessionErr || !hasValidRecoverySession) {
          return {
            ok: false,
            error:
              'Your recovery session is missing or has expired. Please request a new password reset link.',
          };
        }

        const { error: updateErr } = await supabaseClient.auth.updateUser({
          password: newPassword,
        });

        if (updateErr) {
          return {
            ok: false,
            error: mapSupabaseAuthError(updateErr, supabaseHost),
          };
        }

        // End the temporary recovery session so the user signs in cleanly with their new password
        setUser(null);
        setToken(null);
        clearPasswordRecovery();
        await Promise.allSettled([
          fetchWithTimeout('/api/auth/logout', {
            method: 'POST',
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          }),
          supabaseClient.auth.signOut(),
        ]);

        return { ok: true };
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
    [clearPasswordRecovery, isPasswordRecovery, isSupabaseConfigured, supabaseClient]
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
