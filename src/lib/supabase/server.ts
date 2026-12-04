import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function isServerSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(url && serviceKey && url.startsWith('http'));
}

export function createServerSupabaseAdmin(): SupabaseClient | null {
  if (!isServerSupabaseConfigured()) {
    return null;
  }

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) as string;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY as string;

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createServerSupabaseAnon(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey || !url.startsWith('http')) {
    return null;
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
