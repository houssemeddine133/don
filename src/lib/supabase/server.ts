import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cleanEnvValue, isSupabaseConfigValid, normalizeSupabaseUrl } from '../supabase.ts';

export function getServerSupabaseUrl(
  env: Record<string, string | undefined> = process.env
): string | undefined {
  return normalizeSupabaseUrl(
    env.SUPABASE_URL || env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL
  );
}

export function getServerSupabaseAnonKey(
  env: Record<string, string | undefined> = process.env
): string | undefined {
  return cleanEnvValue(
    env.VITE_SUPABASE_ANON_KEY ||
      env.SUPABASE_ANON_KEY ||
      env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
      env.SUPABASE_PUBLISHABLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getServerSupabaseServiceKey(
  env: Record<string, string | undefined> = process.env
): string | undefined {
  return cleanEnvValue(env.SUPABASE_SERVICE_ROLE_KEY);
}

export function isServerSupabaseConfigured(): boolean {
  const url = getServerSupabaseUrl();
  const serviceKey = getServerSupabaseServiceKey();
  return isSupabaseConfigValid({ url, anonKey: serviceKey });
}

export function isServerSupabaseAnonConfigured(): boolean {
  const url = getServerSupabaseUrl();
  const anonKey = getServerSupabaseAnonKey();
  return isSupabaseConfigValid({ url, anonKey });
}

export function createServerSupabaseAdmin(): SupabaseClient | null {
  if (!isServerSupabaseConfigured()) {
    return null;
  }

  const url = getServerSupabaseUrl() as string;
  const serviceKey = getServerSupabaseServiceKey() as string;

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createServerSupabaseAnon(): SupabaseClient | null {
  if (!isServerSupabaseAnonConfigured()) {
    return null;
  }

  const url = getServerSupabaseUrl() as string;
  const anonKey = getServerSupabaseAnonKey() as string;

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createServerSupabaseImplicitAnon(): SupabaseClient | null {
  if (!isServerSupabaseAnonConfigured()) {
    return null;
  }

  const url = getServerSupabaseUrl() as string;
  const anonKey = getServerSupabaseAnonKey() as string;

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      flowType: 'implicit',
    },
  });
}

export function createServerSupabaseForToken(accessToken: string): SupabaseClient | null {
  if (!isServerSupabaseAnonConfigured() || !accessToken.trim()) {
    return null;
  }

  const url = getServerSupabaseUrl() as string;
  const anonKey = getServerSupabaseAnonKey() as string;

  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken.trim()}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
