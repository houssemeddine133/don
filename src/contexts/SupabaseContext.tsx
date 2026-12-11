import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { isRecoveryAccessToken, mapSupabaseAuthError } from '../lib/auth-client';

export interface SupabaseContextValue {
  client: SupabaseClient | null;
  isConfigured: boolean;
  session: Session | null;
  supabaseUser: User | null;
  isInitializing: boolean;
  isPasswordRecovery: boolean;
  authUrlError: string | null;
  clearPasswordRecovery: () => void;
  verifyRecoveryTokenHash: (tokenHash: string) => Promise<{ ok: boolean; error?: string }>;
}

const SupabaseContext = createContext<SupabaseContextValue | undefined>(undefined);

function mapInitializeUrlError(error: { message?: string; name?: string } | null | undefined): string | null {
  if (!error) return null;
  const msg = (error.message || '').trim();
  const name = (error.name || '').trim();
  if (
    name === 'AuthPKCECodeVerifierMissingError' ||
    /code verifier/i.test(msg)
  ) {
    return 'This password reset or verification link could not be verified in this browser. Please open the link in the same browser where you requested it, or request a new reset link.';
  }
  if (/expired/i.test(msg)) {
    return 'This password reset link has expired. Please request a new reset link.';
  }
  if (/invalid/i.test(msg)) {
    return 'This password reset link is invalid or has already been used. Please request a new reset link.';
  }
  return mapSupabaseAuthError(error);
}

export function SupabaseProvider({ children }: { children: React.ReactNode }) {
  const isConfigured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(Boolean(supabase));
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [authUrlError, setAuthUrlError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setIsInitializing(false);
      return;
    }

    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY' || isRecoveryAccessToken(nextSession?.access_token)) {
        setIsPasswordRecovery(true);
        setAuthUrlError(null);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
    });

    Promise.all([supabase.auth.initialize(), supabase.auth.getSession()])
      .then(([initResult, sessionResult]) => {
        if (!mounted) return;
        const nextSession = sessionResult.data.session ?? null;
        setSession(nextSession);
        if (initResult?.error) {
          setAuthUrlError(mapInitializeUrlError(initResult.error));
        }
        if (isRecoveryAccessToken(nextSession?.access_token)) {
          setIsPasswordRecovery(true);
        }
      })
      .finally(() => {
        if (mounted) {
          setIsInitializing(false);
        }
      });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
    setAuthUrlError(null);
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
      if (error || !data.session) {
        const mapped = mapInitializeUrlError(error) || 'Invalid or expired recovery link.';
        setAuthUrlError(mapped);
        return { ok: false, error: mapped };
      }
      setSession(data.session);
      setIsPasswordRecovery(true);
      setAuthUrlError(null);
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
