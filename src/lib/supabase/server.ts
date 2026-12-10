import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cleanEnvValue, isSupabaseConfigValid, normalizeSupabaseUrl } from '../supabase.ts';

export function getServerSupabaseUrl(): string | undefined {
  return normalizeSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
}

export function getServerSupabaseAnonKey(): string | undefined {
  return cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY);
}

export function getServerSupabaseServiceKey(): string | undefined {
  return cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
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
