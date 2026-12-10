import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyNetworkFailure,
  mapHttpStatusError,
  mapSupabaseAuthError,
  parseJsonSafely,
} from './auth-client';

describe('parseJsonSafely', () => {
  it('parses structured JSON errors cleanly', async () => {
    const res = new Response(JSON.stringify({ error: 'Invalid email or password.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
    const result = await parseJsonSafely<{ error?: string }>(res);
    assert.equal(result.data?.error, 'Invalid email or password.');
    assert.equal(result.nonJsonError, undefined);
  });

  it('handles non-JSON HTML 502 responses without throwing SyntaxError', async () => {
    const res = new Response('<html><body><h1>502 Bad Gateway</h1></body></html>', {
      status: 502,
      headers: { 'Content-Type': 'text/html' },
    });
    const result = await parseJsonSafely(res);
    assert.equal(result.data, null);
    assert.ok(result.nonJsonError?.includes('temporarily unavailable'));
  });

  it('handles empty 404 responses cleanly', async () => {
    const res = new Response('', { status: 404 });
    const result = await parseJsonSafely(res);
    assert.equal(result.data, null);
    assert.ok(result.nonJsonError?.includes('HTTP 404'));
  });
});

describe('classifyNetworkFailure', () => {
  it('distinguishes offline browser state', () => {
    const msg = classifyNetworkFailure(new TypeError('Failed to fetch'), true, 'abc.supabase.co');
    assert.ok(msg.toLowerCase().includes('offline'));
  });

  it('distinguishes request timeouts (AbortError)', () => {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    const msg = classifyNetworkFailure(err, false);
    assert.ok(msg.toLowerCase().includes('timed out'));
  });

  it('includes Supabase host context on connection errors when configured', () => {
    const msg = classifyNetworkFailure(
      new TypeError('Failed to fetch'),
      false,
      'demo-project.supabase.co'
    );
    assert.ok(msg.includes('demo-project.supabase.co'));
  });
});

describe('mapSupabaseAuthError & mapHttpStatusError', () => {
  it('maps Invalid login credentials cleanly', () => {
    assert.equal(
      mapSupabaseAuthError({ message: 'Invalid login credentials', status: 400 }),
      'Invalid email or password.'
    );
  });

  it('maps unconfirmed email errors cleanly', () => {
    assert.ok(
      mapSupabaseAuthError({ message: 'Email not confirmed', status: 400 })
        .toLowerCase()
        .includes('confirm')
    );
  });

  it('maps Supabase fetch/CORS errors cleanly', () => {
    const msg = mapSupabaseAuthError(
      { message: 'Failed to fetch', status: 0 },
      'xyz.supabase.co'
    );
    assert.ok(msg.includes('xyz.supabase.co'));
  });

  it('maps 503 status cleanly', () => {
    assert.ok(mapHttpStatusError(503).toLowerCase().includes('unavailable'));
  });
});
