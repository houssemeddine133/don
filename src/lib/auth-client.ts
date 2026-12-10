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
    return {
      data: null,
      nonJsonError: res.ok ? 'Invalid response received from server.' : mapHttpStatusError(res.status),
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
