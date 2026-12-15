export interface SafeJsonResult<T = Record<string, unknown>> {
  data: T | null;
  nonJsonError?: string;
}

export function mapHttpStatusError(status: number): string {
  if (status === 502 || status === 503 || status === 504) {
    return 'Authentication service is temporarily unavailable. Please check your connection and try again.';
  }
  if (status >= 500) {
    return `Authentication server error (HTTP ${status}). Please try again shortly.`;
  }
  if (status === 404) {
    return 'Authentication endpoint was not found (HTTP 404). Please verify the backend service is running.';
  }
  if (status === 429) {
    return 'Too many sign-in attempts. Please wait a moment and try again.';
  }
  return `Authentication request failed (HTTP ${status}).`;
}

export function shouldFallbackToDirectSupabase(
  res: Pick<Response, 'ok' | 'status'>,
  parsed: Pick<SafeJsonResult<unknown>, 'data' | 'nonJsonError'>
): boolean {
  if (parsed.nonJsonError) {
    return true;
  }
  if (res.status === 404 || res.status === 405 || res.status >= 500) {
    return true;
  }
  return false;
}

function isLikelyHtmlPayload(trimmed: string, contentType?: string | null): boolean {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return true;
  }
  return /^<!doctype\s+html\b|^<html\b/i.test(trimmed);
}

export async function parseJsonSafely<T = Record<string, unknown>>(
  res: Response
): Promise<SafeJsonResult<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      data: null,
      nonJsonError: res.ok ? undefined : mapHttpStatusError(res.status),
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      data: null,
      nonJsonError: res.ok ? undefined : mapHttpStatusError(res.status),
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return { data: parsed };
  } catch {
    const htmlReturned = isLikelyHtmlPayload(trimmed, res.headers?.get?.('content-type'));
    return {
      data: null,
      nonJsonError: res.ok
        ? htmlReturned
          ? 'The server returned a web page instead of an API response. Please try again or verify your backend connection.'
          : 'Invalid response received from server.'
        : mapHttpStatusError(res.status),
    };
  }
}

export function classifyNetworkFailure(
  err: unknown,
  isOffline: boolean,
  supabaseHost?: string | null
): string {
  if (isOffline) {
    return 'You appear to be offline. Please check your internet connection and try again.';
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return 'The authentication request timed out. Please check your connection and try again.';
  }
  if (supabaseHost) {
    return `Unable to reach the authentication service (${supabaseHost}). Please verify your internet connection, CORS, and redirect URLs.`;
  }
  return 'Unable to reach the authentication server. Please verify your internet connection and ensure the server is running.';
}

export function mapSupabaseAuthError(
  error: { message?: string; status?: number } | null | undefined,
  supabaseHost?: string | null
): string {
  const msg = (error?.message || '').trim();
  const status = Number(error?.status || 0);

  if (/invalid login credentials|invalid email or password/i.test(msg)) {
    return 'Invalid email or password.';
  }
  if (/email not confirmed/i.test(msg)) {
    return 'Please confirm your email address before signing in.';
  }
  if (/user already registered|already exists/i.test(msg)) {
    return 'An account with this email already exists.';
  }
  if (status === 429 || /rate limit|too many requests/i.test(msg)) {
    return 'Too many authentication attempts. Please wait a minute and try again.';
  }
  if (
    status >= 500 ||
    /failed to fetch|load failed|networkerror|network request failed|timeout|enotfound|econnrefused|cors/i.test(
      msg
    )
  ) {
    return supabaseHost
      ? `Unable to reach Supabase authentication (${supabaseHost}). Verify your Supabase URL, CORS configuration, and redirect URLs.`
      : 'Unable to reach Supabase authentication service. Verify your connection and configuration.';
  }

  return msg || 'Authentication failed.';
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      credentials: 'include',
      signal: init.signal || controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseParamsFragment(raw?: string | null): URLSearchParams {
  if (!raw) return new URLSearchParams();
  const cleaned = raw.replace(/^[?#]+/, '');
  return new URLSearchParams(cleaned);
}

export function extractUrlAuthError(
  search?: string | null,
  hash?: string | null
): string | null {
  const queryParams = parseParamsFragment(search);
  const hashParams = parseParamsFragment(hash);

  const errorCode =
    queryParams.get('error_code') ||
    hashParams.get('error_code') ||
    '';
  const error =
    queryParams.get('error') ||
    hashParams.get('error') ||
    '';
  const description =
    queryParams.get('error_description') ||
    hashParams.get('error_description') ||
    '';

  if (!error && !errorCode && !description) {
    return null;
  }

  if (errorCode === 'otp_expired' || /expired/i.test(description)) {
    return 'This email confirmation or sign-in link has expired. Please sign in or register again to request a fresh link.';
  }
  if (/invalid/i.test(description) && /link|token|otp/i.test(description)) {
    return 'This verification link is invalid or has already been used. Please sign in with your email and password.';
  }
  if (description) {
    return description;
  }
  if (error === 'access_denied') {
    return 'Authentication was cancelled or denied. Please try signing in again.';
  }
  return error || 'Authentication callback failed.';
}

export function hasAuthCallbackParams(
  search?: string | null,
  hash?: string | null
): boolean {
  const queryParams = parseParamsFragment(search);
  const hashParams = parseParamsFragment(hash);
  return Boolean(
    queryParams.has('code') ||
      queryParams.has('token_hash') ||
      hashParams.has('access_token') ||
      hashParams.has('refresh_token')
  );
}

export function resolveEmailRedirectUrl(
  origin?: string | null,
  path = '/login'
): string | undefined {
  if (!origin) return undefined;
  try {
    const parsed = new URL(origin.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${parsed.origin}${normalizedPath}`;
  } catch {
    return undefined;
  }
}

export function isSupabaseDuplicateSignupUser(
  user: { identities?: unknown[] | null } | null | undefined
): boolean {
  return Boolean(user && Array.isArray(user.identities) && user.identities.length === 0);
}

export function extractRecoveryTokenParams(
  search?: string | null,
  hash?: string | null
): { tokenHash?: string; type?: string } {
  const queryParams = parseParamsFragment(search);
  const hashParams = parseParamsFragment(hash);
  const tokenHash = queryParams.get('token_hash') || hashParams.get('token_hash') || undefined;
  const type = queryParams.get('type') || hashParams.get('type') || undefined;
  return { tokenHash, type };
}

function decodeBase64UrlUtf8(segment: string): string | null {
  try {
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64 + '='.repeat(padLength);
    if (typeof atob === 'function') {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder().decode(bytes);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(padded, 'base64').toString('utf8');
    }
    return null;
  } catch {
    return null;
  }
}

export function isRecoveryAccessToken(accessToken?: string | null): boolean {
  if (!accessToken || typeof accessToken !== 'string') return false;
  const parts = accessToken.split('.');
  if (parts.length !== 3 || !parts[1]) return false;

  const decoded = decodeBase64UrlUtf8(parts[1]);
  if (!decoded) return false;

  try {
    const payload = JSON.parse(decoded) as { amr?: Array<{ method?: string } | string> };
    if (!Array.isArray(payload.amr)) return false;
    return payload.amr.some((entry) =>
      typeof entry === 'string' ? entry === 'recovery' : entry?.method === 'recovery'
    );
  } catch {
    return false;
  }
}

export interface SupabaseCallbackParams {
  error: string | null;
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  hasAnyCallbackParam: boolean;
}

export function parseSupabaseCallbackParams(
  search?: string | null,
  hash?: string | null
): SupabaseCallbackParams {
  const queryParams = parseParamsFragment(search);
  const hashParams = parseParamsFragment(hash);

  const error = extractUrlAuthError(search, hash);
  const code = queryParams.get('code') || null;
  const tokenHash = queryParams.get('token_hash') || hashParams.get('token_hash') || null;
  const type = queryParams.get('type') || hashParams.get('type') || null;
  const accessToken = hashParams.get('access_token') || null;
  const refreshToken = hashParams.get('refresh_token') || null;

  const hasAnyCallbackParam = Boolean(
    error || code || tokenHash || (accessToken && refreshToken)
  );

  return {
    error,
    code,
    tokenHash,
    type,
    accessToken,
    refreshToken,
    hasAnyCallbackParam,
  };
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

export function resolvePasswordResetRedirectUrl(
  windowOrigin?: string | null,
  configuredSiteUrl?: string | null,
  path = '/reset-password'
): string | undefined {
  const originCandidate = resolveEmailRedirectUrl(windowOrigin, path);
  const configuredCandidate = resolveEmailRedirectUrl(configuredSiteUrl, path);

  if (originCandidate && windowOrigin && !isLocalhostOrigin(windowOrigin)) {
    return originCandidate;
  }
  if (configuredCandidate) {
    return configuredCandidate;
  }
  return originCandidate;
}

export function stripAuthCallbackParamsFromUrl(rawHref: string): string {
  try {
    const parsed = new URL(rawHref);
    const authQueryKeys = [
      'code',
      'token_hash',
      'type',
      'error',
      'error_code',
      'error_description',
    ];
    for (const key of authQueryKeys) {
      parsed.searchParams.delete(key);
    }

    const hashParams = parseParamsFragment(parsed.hash);
    const authHashKeys = [
      'access_token',
      'refresh_token',
      'expires_in',
      'expires_at',
      'token_type',
      'provider_token',
      'provider_refresh_token',
      'type',
      'error',
      'error_code',
      'error_description',
    ];
    for (const key of authHashKeys) {
      hashParams.delete(key);
    }
    const remainingHash = hashParams.toString();
    parsed.hash = remainingHash ? `#${remainingHash}` : '';

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return rawHref;
  }
}

