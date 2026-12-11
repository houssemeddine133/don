import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSupabaseBrowserClient,
  getConfiguredPublicSiteUrl,
  getPublicSupabaseEnv,
  isSupabaseConfigValid,
} from './supabase.ts';

test('isSupabaseConfigValid returns false when env vars are missing or empty', () => {
  assert.equal(isSupabaseConfigValid({}), false);
  assert.equal(isSupabaseConfigValid({ url: '', anonKey: '' }), false);
  assert.equal(isSupabaseConfigValid({ url: 'not-a-url', anonKey: 'abc' }), false);
  assert.equal(isSupabaseConfigValid({ url: 'https://example.supabase.co', anonKey: '' }), false);
});

test('isSupabaseConfigValid returns true for valid https URL and anon key', () => {
  assert.equal(
    isSupabaseConfigValid({
      url: 'https://example.supabase.co',
      anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholder',
    }),
    true
  );
});

test('getPublicSupabaseEnv supports publishable key aliases and strips quotes/trailing slashes', () => {
  const cfg = getPublicSupabaseEnv({
    VITE_SUPABASE_URL: ' "https://proj.supabase.co/" ',
    VITE_SUPABASE_PUBLISHABLE_KEY: "'sb_publishable_test_123'",
  });
  assert.equal(cfg.url, 'https://proj.supabase.co');
  assert.equal(cfg.anonKey, 'sb_publishable_test_123');
});

test('createSupabaseBrowserClient returns null when unconfigured and a client when valid', () => {
  assert.equal(createSupabaseBrowserClient({ url: '', anonKey: '' }), null);

  const client = createSupabaseBrowserClient({
    url: 'https://example.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholder',
  });
  assert.ok(client);
  assert.equal(typeof client.auth.getSession, 'function');
  assert.equal(typeof client.from, 'function');
});

test('getConfiguredPublicSiteUrl normalizes VITE_SITE_URL and rejects placeholders', () => {
  assert.equal(
    getConfiguredPublicSiteUrl({ VITE_SITE_URL: ' "https://sadaqati.vercel.app/" ' }),
    'https://sadaqati.vercel.app'
  );
  assert.equal(
    getConfiguredPublicSiteUrl({ VITE_APP_URL: 'https://MY_APP_URL' }),
    undefined
  );
  assert.equal(getConfiguredPublicSiteUrl({}), undefined);
});
