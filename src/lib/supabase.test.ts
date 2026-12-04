import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseBrowserClient, isSupabaseConfigValid } from './supabase';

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
