import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyNetworkFailure,
  extractRecoveryTokenParams,
  extractUrlAuthError,
  hasAuthCallbackParams,
  isRecoveryAccessToken,
  isSupabaseDuplicateSignupUser,
  mapHttpStatusError,
  mapSupabaseAuthError,
  parseJsonSafely,
  parseSupabaseCallbackParams,
  resolveEmailRedirectUrl,
  resolvePasswordResetRedirectUrl,
  shouldFallbackToDirectSupabase,
  stripAuthCallbackParamsFromUrl,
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

  it('detects 200 HTML SPA fallback responses and triggers direct Supabase fallback', async () => {
    const htmlRes = new Response('<!doctype html><html><body>SPA</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    const parsedHtml = await parseJsonSafely(htmlRes);
    assert.equal(parsedHtml.data, null);
    assert.ok(parsedHtml.nonJsonError?.toLowerCase().includes('web page'));
    assert.equal(shouldFallbackToDirectSupabase(htmlRes, parsedHtml), true);

    const err500 = new Response('Internal error', { status: 500 });
    const parsed500 = await parseJsonSafely(err500);
    assert.equal(shouldFallbackToDirectSupabase(err500, parsed500), true);

    const auth401 = new Response(JSON.stringify({ error: 'Invalid email or password.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
    const parsed401 = await parseJsonSafely(auth401);
    assert.equal(shouldFallbackToDirectSupabase(auth401, parsed401), false);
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

describe('Supabase callback URL & signup helpers', () => {
  it('extracts expired OTP error from query or hash', () => {
    const fromQuery = extractUrlAuthError(
      '?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
      ''
    );
    assert.ok(fromQuery?.toLowerCase().includes('expired'));

    const fromHash = extractUrlAuthError(
      '',
      '#error=access_denied&error_description=User+cancelled+login'
    );
    assert.equal(fromHash, 'User cancelled login');
    assert.equal(extractUrlAuthError('', ''), null);
  });

  it('detects PKCE/hash callback parameters', () => {
    assert.equal(hasAuthCallbackParams('?code=abc123', ''), true);
    assert.equal(hasAuthCallbackParams('', '#access_token=jwt&refresh_token=ref'), true);
    assert.equal(hasAuthCallbackParams('?confirmed=1', ''), false);
  });

  it('resolves valid production emailRedirectTo URLs and ignores invalid origins', () => {
    assert.equal(
      resolveEmailRedirectUrl('https://sadaqati.vercel.app/', '/login'),
      'https://sadaqati.vercel.app/login'
    );
    assert.equal(
      resolveEmailRedirectUrl('https://sadaqati.vercel.app', 'auth/callback'),
      'https://sadaqati.vercel.app/auth/callback'
    );
    assert.equal(resolveEmailRedirectUrl('file://localhost', '/login'), undefined);
    assert.equal(resolveEmailRedirectUrl(undefined, '/login'), undefined);
  });

  it('detects duplicate Supabase signups when identities array is empty', () => {
    assert.equal(isSupabaseDuplicateSignupUser({ identities: [] }), true);
    assert.equal(isSupabaseDuplicateSignupUser({ identities: [{ id: '1' }] }), false);
    assert.equal(isSupabaseDuplicateSignupUser(null), false);
  });

  it('extracts recovery token_hash parameters and detects recovery AMR JWT claims', () => {
    const parsed = extractRecoveryTokenParams('?token_hash=tok123&type=recovery', '');
    assert.equal(parsed.tokenHash, 'tok123');
    assert.equal(parsed.type, 'recovery');

    const encodeSeg = (obj: object) =>
      Buffer.from(JSON.stringify(obj)).toString('base64url');
    const recoveryJwt = `${encodeSeg({ alg: 'HS256' })}.${encodeSeg({
      sub: 'u1',
      amr: [{ method: 'recovery', timestamp: 1700000000 }],
    })}.sig`;
    const passwordJwt = `${encodeSeg({ alg: 'HS256' })}.${encodeSeg({
      sub: 'u1',
      amr: [{ method: 'password', timestamp: 1700000000 }],
    })}.sig`;

    assert.equal(isRecoveryAccessToken(recoveryJwt), true);
    assert.equal(isRecoveryAccessToken(passwordJwt), false);
    assert.equal(isRecoveryAccessToken('invalid-token'), false);
    assert.equal(isRecoveryAccessToken(null), false);
  });

  it('parses callback parameters across PKCE, OTP token_hash, implicit hash, and errors', () => {
    const hashRecovery = parseSupabaseCallbackParams(
      '',
      '#access_token=jwt_tok&refresh_token=ref_tok&type=recovery'
    );
    assert.equal(hashRecovery.accessToken, 'jwt_tok');
    assert.equal(hashRecovery.refreshToken, 'ref_tok');
    assert.equal(hashRecovery.type, 'recovery');
    assert.equal(hashRecovery.hasAnyCallbackParam, true);

    const pkce = parseSupabaseCallbackParams('?code=pkce_code_123&type=recovery', '');
    assert.equal(pkce.code, 'pkce_code_123');
    assert.equal(pkce.type, 'recovery');
    assert.equal(pkce.hasAnyCallbackParam, true);

    const otp = parseSupabaseCallbackParams('?token_hash=otp_hash&type=recovery', '');
    assert.equal(otp.tokenHash, 'otp_hash');
    assert.equal(otp.type, 'recovery');
    assert.equal(otp.hasAnyCallbackParam, true);

    const err = parseSupabaseCallbackParams(
      '?error=access_denied&error_code=otp_expired&error_description=Link+expired',
      ''
    );
    assert.ok(err.error?.toLowerCase().includes('expired'));
    assert.equal(err.hasAnyCallbackParam, true);

    const clean = parseSupabaseCallbackParams('?passwordReset=1', '');
    assert.equal(clean.hasAnyCallbackParam, false);
  });

  it('prefers live non-localhost origin and replaces localhost with configured VITE_SITE_URL', () => {
    assert.equal(
      resolvePasswordResetRedirectUrl(
        'https://sadaqati.vercel.app',
        'https://fallback.vercel.app',
        '/reset-password'
      ),
      'https://sadaqati.vercel.app/reset-password'
    );
    assert.equal(
      resolvePasswordResetRedirectUrl(
        'http://localhost:3000',
        'https://sadaqati.vercel.app',
        '/reset-password'
      ),
      'https://sadaqati.vercel.app/reset-password'
    );
    assert.equal(
      resolvePasswordResetRedirectUrl('http://127.0.0.1:3000', undefined, '/reset-password'),
      'http://127.0.0.1:3000/reset-password'
    );
  });

  it('strips sensitive auth callback tokens and error parameters while preserving unrelated query params', () => {
    assert.equal(
      stripAuthCallbackParamsFromUrl(
        'https://sadaqati.vercel.app/reset-password?code=abc&type=recovery&keep=1#access_token=secret&refresh_token=ref'
      ),
      '/reset-password?keep=1'
    );
    assert.equal(
      stripAuthCallbackParamsFromUrl(
        'https://sadaqati.vercel.app/login?passwordReset=1&error=access_denied&error_description=Expired'
      ),
      '/login?passwordReset=1'
    );
  });
});

