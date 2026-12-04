import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  url?: string;
  anonKey?: string;
}

export function getPublicSupabaseEnv(): SupabaseEnvConfig {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return {
    url: env?.VITE_SUPABASE_URL?.trim(),
    anonKey: env?.VITE_SUPABASE_ANON_KEY?.trim(),
  };
}

export function isSupabaseConfigValid(config: SupabaseEnvConfig): boolean {
  if (!config.url || !config.anonKey) {
    return false;
  }
  try {
    const parsed = new URL(config.url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function createSupabaseBrowserClient(
  config: SupabaseEnvConfig = getPublicSupabaseEnv()
): SupabaseClient | null {
  if (!isSupabaseConfigValid(config)) {
    return null;
  }

  return createClient(config.url as string, config.anonKey as string, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export function isSupabaseConfigured(): boolean {
  return isSupabaseConfigValid(getPublicSupabaseEnv());
}

export const supabase: SupabaseClient | null = createSupabaseBrowserClient();

export function getSupabaseClient(): SupabaseClient | null {
  return supabase;
}
