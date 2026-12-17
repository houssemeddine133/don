import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  url?: string;
  anonKey?: string;
}

export function cleanEnvValue(value?: string | null): string | undefined {
  if (!value) return undefined;
  let trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed || undefined;
}

export function normalizeSupabaseUrl(rawUrl?: string | null): string | undefined {
  const cleaned = cleanEnvValue(rawUrl);
  if (!cleaned) return undefined;
  return cleaned.replace(/\/+$/, '');
}

export function getPublicSupabaseEnv(
  envOverride?: Record<string, string | undefined>
): SupabaseEnvConfig {
  const env =
    envOverride ||
    (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const rawKey =
    env?.VITE_SUPABASE_ANON_KEY ||
    env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env?.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY;
  return {
    url: normalizeSupabaseUrl(env?.VITE_SUPABASE_URL),
    anonKey: cleanEnvValue(rawKey),
  };
}

export function getSupabaseProjectHost(
  config: SupabaseEnvConfig = getPublicSupabaseEnv()
): string | null {
  if (!config.url) return null;
  try {
    return new URL(config.url).host;
  } catch {
    return null;
  }
}

export function isSupabaseConfigValid(config: SupabaseEnvConfig): boolean {
  const url = normalizeSupabaseUrl(config.url);
  const anonKey = cleanEnvValue(config.anonKey);
  if (!url || !anonKey) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname) &&
      !url.includes('MY_SUPABASE') &&
      !anonKey.includes('MY_SUPABASE') &&
      !anonKey.includes('YOUR_') &&
      anonKey.length >= 20
    );
  } catch {
    return false;
  }
}

export function getConfiguredPublicSiteUrl(
  envOverride?: Record<string, string | undefined>
): string | undefined {
  const env =
    envOverride ||
    (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const candidate = normalizeSupabaseUrl(
    env?.VITE_SITE_URL || env?.VITE_PUBLIC_SITE_URL || env?.VITE_APP_URL
  );
  if (!candidate || candidate.includes('MY_APP_URL')) {
    return undefined;
  }
  return candidate;
}

export function createSupabaseBrowserClient(
  config: SupabaseEnvConfig = getPublicSupabaseEnv()
): SupabaseClient | null {
  if (!isSupabaseConfigValid(config)) {
    return null;
  }

  const normalizedUrl = normalizeSupabaseUrl(config.url) as string;
  const normalizedAnonKey = cleanEnvValue(config.anonKey) as string;

  return createClient(normalizedUrl, normalizedAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Processed deterministically inside SupabaseProvider so tokens/errors/events never race React mount
      detectSessionInUrl: false,
      // Implicit flow ensures email recovery and confirmation links work across desktop & mobile browsers
      flowType: 'implicit',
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
