import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { EmailOtpType, Session, SupabaseClient, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  isRecoveryAccessToken,
  mapSupabaseAuthError,
  parseSupabaseCallbackParams,
  stripAuthCallbackParamsFromUrl,
} from '../lib/auth-client';

export interface SupabaseContextValue {
  client: SupabaseClient | null;
  isConfigured: boolean;
  session: Session | null;
  supabaseUser: User | null;
  isInitializing: boolean;
  isPasswordRecovery: boolean;
  authUrlError: string | null;
  authUrlErrorPath: string | null;
  clearAuthUrlError: () => void;
  clearPasswordRecovery: () => void;
  verifyRecoveryTokenHash: (tokenHash: string) => Promise<{ ok: boolean; error?: string }>;
}

const SupabaseContext = createContext<SupabaseContextValue | undefined>(undefined);

const ALLOWED_EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

function mapInitializeUrlError(error: { message?: string; name?: string } | null | undefined): string | null {
  if (!error) return null;
  const msg = (error.message || '').trim();
  const name = (error.name || '').trim();
  if (
    name === 'AuthPKCECodeVerifierMissingError' ||
    /code verifier/i.test(msg)
  ) {
    return 'This password reset or verification link could not be verified in this browser. Please request a new reset link.';
  }
  if (/expired/i.test(msg)) {
    return 'This password reset link has expired. Please request a new reset link.';
  }
  if (/invalid|already been used|not found/i.test(msg)) {
    return 'This password reset link is invalid or has already been used. Please request a new reset link.';
  }
  return mapSupabaseAuthError(error);
}

function replaceCleanBrowserUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = stripAuthCallbackParamsFromUrl(window.location.href);
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (cleaned !== current) {
      window.history.replaceState({}, document.title, cleaned);
    }
  } catch {
    // Ignore history API errors in restricted environments
  }
}

// Provides the shared Supabase client, current session, and password-recovery state to the app.
export function SupabaseProvider({ children }: { children: React.ReactNode }) {
  const isConfigured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(Boolean(supabase));
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [authUrlError, setAuthUrlError] = useState<string | null>(null);
  const [authUrlErrorPath, setAuthUrlErrorPath] = useState<string | null>(null);

  useEffect(() => {
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
    const urlParams =
      typeof window !== 'undefined'
        ? parseSupabaseCallbackParams(window.location.search, window.location.hash)
        : null;

    if (!supabase) {
      if (urlParams?.error) {
        setAuthUrlError(urlParams.error);
        setAuthUrlErrorPath(currentPath);
        replaceCleanBrowserUrl();
      }
      setIsInitializing(false);
      return;
    }

    const client = supabase;
    let mounted = true;

    // Listen for Supabase Auth changes (sign in, sign out, password recovery mode)
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY' || isRecoveryAccessToken(nextSession?.access_token)) {
        setIsPasswordRecovery(true);
        setAuthUrlError(null);
        setAuthUrlErrorPath(null);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
    });

    async function processInitialAuthState() {
      try {
        if (urlParams?.error) {
          if (!mounted) return;
          setSession(null);
          setIsPasswordRecovery(false);
          setAuthUrlError(urlParams.error);
          setAuthUrlErrorPath(currentPath);
          replaceCleanBrowserUrl();
          return;
        }

        if (urlParams?.tokenHash && urlParams.type) {
          const otpType = ALLOWED_EMAIL_OTP_TYPES.has(urlParams.type as EmailOtpType)
            ? (urlParams.type as EmailOtpType)
            : 'recovery';
          const { data, error } = await client.auth.verifyOtp({
            token_hash: urlParams.tokenHash,
            type: otpType,
          });
          replaceCleanBrowserUrl();
          if (!mounted) return;

          if (error || !data.session) {
            setSession(null);
            setIsPasswordRecovery(false);
            setAuthUrlError(
              mapInitializeUrlError(error) ||
                'This password reset link is invalid or has expired. Please request a new reset link.'
            );
            setAuthUrlErrorPath(currentPath);
            return;
          }

          setSession(data.session);
          setAuthUrlError(null);
          setAuthUrlErrorPath(null);
          if (otpType === 'recovery' || isRecoveryAccessToken(data.session.access_token)) {
            setIsPasswordRecovery(true);
          }
          return;
        }

        if (urlParams?.code) {
          const { data, error } = await client.auth.exchangeCodeForSession(urlParams.code);
          replaceCleanBrowserUrl();
          if (!mounted) return;

          if (error || !data.session) {
            setSession(null);
            setIsPasswordRecovery(false);
            setAuthUrlError(
              mapInitializeUrlError(error) ||
                'This verification or password reset link could not be verified. Please request a new reset link.'
            );
            setAuthUrlErrorPath(currentPath);
            return;
          }

          setSession(data.session);
          setAuthUrlError(null);
          setAuthUrlErrorPath(null);
          const redirectType = (data as { redirectType?: string }).redirectType;
          if (
            urlParams.type === 'recovery' ||
            redirectType === 'recovery' ||
            isRecoveryAccessToken(data.session.access_token)
          ) {
            setIsPasswordRecovery(true);
          }
          return;
        }

        if (urlParams?.accessToken && urlParams.refreshToken) {
          const { data, error } = await client.auth.setSession({
            access_token: urlParams.accessToken,
            refresh_token: urlParams.refreshToken,
          });
          replaceCleanBrowserUrl();
          if (!mounted) return;

          if (error || !data.session) {
            setSession(null);
            setIsPasswordRecovery(false);
            setAuthUrlError(
              mapInitializeUrlError(error) ||
                'This password reset link is invalid or has expired. Please request a new reset link.'
            );
            setAuthUrlErrorPath(currentPath);
            return;
          }

          setSession(data.session);
          setAuthUrlError(null);
          setAuthUrlErrorPath(null);
          if (
            urlParams.type === 'recovery' ||
            isRecoveryAccessToken(data.session.access_token)
          ) {
            setIsPasswordRecovery(true);
          }
          return;
        }

        const { data: sessionResult, error: sessionError } = await client.auth.getSession();
        if (!mounted) return;
        if (sessionError) {
          setSession(null);
          return;
        }
        const nextSession = sessionResult.session ?? null;
        setSession(nextSession);
        if (isRecoveryAccessToken(nextSession?.access_token)) {
          setIsPasswordRecovery(true);
        }
      } catch (err) {
        if (!mounted) return;
        if (urlParams?.hasAnyCallbackParam) {
          replaceCleanBrowserUrl();
          setSession(null);
          setIsPasswordRecovery(false);
          setAuthUrlError(
            mapInitializeUrlError(
              err instanceof Error ? { message: err.message, name: err.name } : null
            ) || 'Unable to verify your authentication link. Please request a new reset link.'
          );
          setAuthUrlErrorPath(currentPath);
        }
      } finally {
        if (mounted) {
          setIsInitializing(false);
        }
      }
    }

    processInitialAuthState();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const clearAuthUrlError = useCallback(() => {
    setAuthUrlError(null);
    setAuthUrlErrorPath(null);
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
    setAuthUrlError(null);
    setAuthUrlErrorPath(null);
  }, []);

  const verifyRecoveryTokenHash = useCallback(
    async (tokenHash: string): Promise<{ ok: boolean; error?: string }> => {
      if (!supabase) {
        return { ok: false, error: 'Supabase Authentication is not configured.' };
      }
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'recovery',
      });
      replaceCleanBrowserUrl();
      if (error || !data.session) {
        const mapped = mapInitializeUrlError(error) || 'Invalid or expired recovery link.';
        setAuthUrlError(mapped);
        setAuthUrlErrorPath(
          typeof window !== 'undefined' ? window.location.pathname : '/reset-password'
        );
        return { ok: false, error: mapped };
      }
      setSession(data.session);
      setIsPasswordRecovery(true);
      setAuthUrlError(null);
      setAuthUrlErrorPath(null);
      return { ok: true };
    },
    []
  );

  return (
    <SupabaseContext.Provider
      value={{
        client: supabase,
        isConfigured,
        session,
        supabaseUser: session?.user ?? null,
        isInitializing,
        isPasswordRecovery,
        authUrlError,
        authUrlErrorPath,
        clearAuthUrlError,
        clearPasswordRecovery,
        verifyRecoveryTokenHash,
      }}
    >
      {children}
    </SupabaseContext.Provider>
  );
}

export function useSupabase(): SupabaseContextValue {
  const ctx = useContext(SupabaseContext);
  if (!ctx) {
    throw new Error('useSupabase must be used within SupabaseProvider');
  }
  return ctx;
}
