import type { Session, SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';
import { getConfiguredPublicSiteUrl, getSupabaseProjectHost } from '../lib/supabase';
import { buildSupabaseUserProfile, normalizeEmail } from '../lib/admin-rbac';
import {
  classifyNetworkFailure,
  fetchWithTimeout,
  isRecoveryAccessToken,
  isSupabaseDuplicateSignupUser,
  mapSupabaseAuthError,
  parseJsonSafely,
  resolvePasswordResetRedirectUrl,
  shouldFallbackToDirectSupabase,
} from '../lib/auth-client';
import type { Locale, UserProfile, UserRole } from '../types/database';

export interface RegisterUserInput {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  wilaya: string;
  country?: string;
  preferredLocale: Locale;
  acceptedPrivacy: boolean;
}

export interface RegisterUserResult {
  ok: boolean;
  requiresEmailConfirmation?: boolean;
  message?: string;
  error?: string;
  user?: UserProfile;
  token?: string | null;
}

export interface UpdateProfileInput {
  fullName: string;
  wilaya: string;
  country: string;
  phone: string;
  bio: string;
  preferredLocale: Locale;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  user?: UserProfile;
  token?: string | null;
}

export interface OwnerSetupStatus {
  supabaseConfigured: boolean;
  ownerClaimed: boolean;
  requiresSetupPasscode: boolean;
  ownerEmailHint?: string;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function getCurrentOrigin(): string | undefined {
  return typeof window !== 'undefined' ? window.location.origin : undefined;
}

// Read the user's profile and admin permissions from Supabase tables.
// This runs after Supabase login so the frontend knows the user's role (donor, organizer, admin, etc.).
export async function loadUserProfileAndAdminRole(
  supabaseClient: SupabaseClient | null,
  supaUser: SupabaseUser
): Promise<{
  profileRow: Record<string, unknown> | null;
  adminRoleRow: Record<string, unknown> | null;
}> {
  let profileRow: Record<string, unknown> | null = null;
  let adminRoleRow: Record<string, unknown> | null = null;

  if (!supabaseClient) {
    return { profileRow, adminRoleRow };
  }

  const [profileResult, adminResult] = await Promise.allSettled([
    supabaseClient
      .from('profiles')
      .select(
        'role, full_name, wilaya, country, preferred_locale, organizer_approved, account_status, created_at'
      )
      .eq('id', supaUser.id)
      .maybeSingle(),
    supabaseClient
      .from('admin_roles')
      .select('admin_role, permissions, is_active, is_platform_owner')
      .eq('user_id', supaUser.id)
      .limit(1),
  ]);

  if (profileResult.status === 'fulfilled' && !profileResult.value.error) {
    profileRow = (profileResult.value.data as Record<string, unknown> | null) ?? null;
  }

  if (
    adminResult.status === 'fulfilled' &&
    !adminResult.value.error &&
    Array.isArray(adminResult.value.data) &&
    adminResult.value.data.length > 0
  ) {
    adminRoleRow = adminResult.value.data[0] as Record<string, unknown>;
  } else if (supaUser.email) {
    // Fallback check by email in case an admin was invited before their user_id was linked
    const emailResult = await supabaseClient
      .from('admin_roles')
      .select('admin_role, permissions, is_active, is_platform_owner')
      .ilike('email', normalizeEmail(supaUser.email))
      .limit(1);

    if (!emailResult.error && Array.isArray(emailResult.data) && emailResult.data.length > 0) {
      adminRoleRow = emailResult.data[0] as Record<string, unknown>;
    }
  }

  return { profileRow, adminRoleRow };
}

// Rebuild a user's profile directly from a Supabase browser session if the backend API cannot be reached.
async function hydrateProfileFromSupabaseSession(
  supabaseClient: SupabaseClient | null,
  supabaseSession: Session | null
): Promise<{ user: UserProfile | null; token: string | null }> {
  if (!supabaseSession?.user) {
    return { user: null, token: null };
  }

  const { profileRow, adminRoleRow } = await loadUserProfileAndAdminRole(
    supabaseClient,
    supabaseSession.user
  );
  const resolved = buildSupabaseUserProfile({
    supaUser: supabaseSession.user,
    profileRow,
    adminRoleRow,
  });

  if (!resolved.profile) {
    await supabaseClient?.auth.signOut().catch(() => {});
    return { user: null, token: null };
  }

  return {
    user: resolved.profile,
    token: supabaseSession.access_token,
  };
}

// Check if the visitor already has an active login session (either via server HttpOnly cookie or Supabase).
export async function restoreUserSession(
  supabaseClient: SupabaseClient | null,
  supabaseSession: Session | null
): Promise<{ user: UserProfile | null; token: string | null }> {
  try {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (supabaseSession?.access_token) {
      headers.Authorization = `Bearer ${supabaseSession.access_token}`;
    }

    const res = await fetchWithTimeout('/api/auth/session', {
      method: 'GET',
      headers,
    });

    if (res.ok) {
      const { data } = await parseJsonSafely<{ token?: string; user?: UserProfile | null }>(res);
      if (data?.user) {
        return {
          user: data.user,
          token: data.token || supabaseSession?.access_token || null,
        };
      }
    }

    if (supabaseSession?.user) {
      return await hydrateProfileFromSupabaseSession(supabaseClient, supabaseSession);
    }
    return { user: null, token: null };
  } catch {
    if (supabaseSession?.user) {
      return await hydrateProfileFromSupabaseSession(supabaseClient, supabaseSession);
    }
    return { user: null, token: null };
  }
}

// Sign in directly with Supabase Auth when the Express backend is offline or serverless-only.
async function loginDirectlyWithSupabase(
  email: string,
  password: string,
  supabaseClient: SupabaseClient | null
): Promise<AuthActionResult | null> {
  if (!supabaseClient) return null;

  const supabaseHost = getSupabaseProjectHost();
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: normalizeEmail(email),
      password,
    });

    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error, supabaseHost) };
    }
    if (!data.user || !data.session) {
      return { ok: false, error: 'Invalid email or password.' };
    }

    const { profileRow, adminRoleRow } = await loadUserProfileAndAdminRole(
      supabaseClient,
      data.user
    );
    const resolved = buildSupabaseUserProfile({
      supaUser: data.user,
      profileRow,
      adminRoleRow,
    });

    if (!resolved.profile) {
      await supabaseClient.auth.signOut().catch(() => {});
      return { ok: false, error: resolved.blockedError || 'Account access denied.' };
    }

    return {
      ok: true,
      user: resolved.profile,
      token: data.session.access_token,
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Log a user in via the backend /api/auth/login route (or Supabase Auth fallback).
export async function loginUser(
  email: string,
  password: string,
  supabaseClient: SupabaseClient | null,
  isSupabaseConfigured: boolean
): Promise<AuthActionResult> {
  const supabaseHost = isSupabaseConfigured ? getSupabaseProjectHost() : null;

  try {
    const res = await fetchWithTimeout('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email, password }),
    });

    const { data, nonJsonError } = await parseJsonSafely<{
      token?: string;
      refreshToken?: string;
      user?: UserProfile;
      error?: string;
    }>(res);

    if (res.ok && data?.user) {
      if (supabaseClient && data.token && data.refreshToken) {
        await supabaseClient.auth
          .setSession({
            access_token: data.token,
            refresh_token: data.refreshToken,
          })
          .catch(() => {});
      }
      return {
        ok: true,
        user: data.user,
        token: data.token || null,
      };
    }

    if (
      shouldFallbackToDirectSupabase(res, { data, nonJsonError }) ||
      (res.ok && !data?.user)
    ) {
      const direct = await loginDirectlyWithSupabase(email, password, supabaseClient);
      if (direct) return direct;
    }

    return {
      ok: false,
      error: data?.error || nonJsonError || 'Invalid email or password.',
    };
  } catch (err) {
    const direct = await loginDirectlyWithSupabase(email, password, supabaseClient);
    if (direct) return direct;

    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Register a new user directly with Supabase Auth when the backend route is unavailable.
async function registerDirectlyWithSupabase(
  input: RegisterUserInput,
  supabaseClient: SupabaseClient | null
): Promise<RegisterUserResult | null> {
  if (!supabaseClient) return null;

  const supabaseHost = getSupabaseProjectHost();
  const emailRedirectTo = resolvePasswordResetRedirectUrl(
    getCurrentOrigin(),
    getConfiguredPublicSiteUrl(),
    '/login'
  );

  try {
    const { data: signUpData, error: signUpError } = await supabaseClient.auth.signUp({
      email: normalizeEmail(input.email),
      password: input.password,
      options: {
        emailRedirectTo,
        data: {
          full_name: input.fullName,
          role: input.role,
          wilaya: input.wilaya,
          country: input.country || 'Algeria',
          preferred_locale: input.preferredLocale,
        },
      },
    });

    if (signUpError) {
      return { ok: false, error: mapSupabaseAuthError(signUpError, supabaseHost) };
    }
    if (!signUpData.user) {
      return { ok: false, error: 'Registration failed. Please try again.' };
    }
    if (isSupabaseDuplicateSignupUser(signUpData.user)) {
      return { ok: false, error: 'An account with this email already exists.' };
    }

    if (signUpData.session) {
      // Save profile details; database trigger 008 also creates a row automatically
      try {
        await supabaseClient.from('profiles').upsert(
          {
            id: signUpData.user.id,
            role: input.role,
            full_name: input.fullName,
            wilaya: input.wilaya,
            country: input.country || 'Algeria',
            preferred_locale: input.preferredLocale,
            organizer_approved: input.role !== 'organizer',
            account_status: input.role === 'organizer' ? 'pending_approval' : 'active',
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
      } catch {
        // Ignore if database trigger already handled creation
      }

      const resolved = buildSupabaseUserProfile({ supaUser: signUpData.user });
      return {
        ok: true,
        user: resolved.profile!,
        token: signUpData.session.access_token,
      };
    }

    return {
      ok: true,
      requiresEmailConfirmation: true,
      message:
        'Account created. Please check your email inbox and click the confirmation link before signing in.',
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Create a new Donor, Beneficiary, or Organizer account.
export async function registerUser(
  input: RegisterUserInput,
  supabaseClient: SupabaseClient | null,
  isSupabaseConfigured: boolean
): Promise<RegisterUserResult> {
  const supabaseHost = isSupabaseConfigured ? getSupabaseProjectHost() : null;

  try {
    const res = await fetchWithTimeout('/api/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(input),
    });

    const { data, nonJsonError } = await parseJsonSafely<{
      token?: string;
      refreshToken?: string;
      requiresEmailConfirmation?: boolean;
      message?: string;
      user?: UserProfile | null;
      error?: string;
    }>(res);

    if (res.ok && data?.requiresEmailConfirmation) {
      return {
        ok: true,
        requiresEmailConfirmation: true,
        message:
          data.message ||
          'Account created. Please check your email inbox and click the confirmation link before signing in.',
      };
    }

    if (res.ok && data?.user) {
      if (supabaseClient && data.token && data.refreshToken) {
        await supabaseClient.auth
          .setSession({
            access_token: data.token,
            refresh_token: data.refreshToken,
          })
          .catch(() => {});
      }
      return {
        ok: true,
        user: data.user,
        token: data.token || null,
      };
    }

    if (
      shouldFallbackToDirectSupabase(res, { data, nonJsonError }) ||
      (res.ok && !data?.user && !data?.requiresEmailConfirmation)
    ) {
      const direct = await registerDirectlyWithSupabase(input, supabaseClient);
      if (direct) return direct;
    }

    return {
      ok: false,
      error: data?.error || nonJsonError || 'Registration failed.',
    };
  } catch (err) {
    const direct = await registerDirectlyWithSupabase(input, supabaseClient);
    if (direct) return direct;

    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Update the signed-in user's profile directly in Supabase if the backend route is unavailable.
async function updateProfileDirectlyInSupabase(
  input: UpdateProfileInput,
  currentUser: UserProfile | null,
  supabaseClient: SupabaseClient | null
): Promise<AuthActionResult | null> {
  if (!supabaseClient || !currentUser) return null;

  const supabaseHost = getSupabaseProjectHost();
  try {
    const cleanName = input.fullName.trim();
    if (cleanName.length < 2) {
      return { ok: false, error: 'Full name must be at least 2 characters.' };
    }

    const { error: dbError } = await supabaseClient
      .from('profiles')
      .update({
        full_name: cleanName,
        wilaya: input.wilaya.trim() || null,
        country: input.country.trim() || 'Algeria',
        preferred_locale: input.preferredLocale,
      })
      .eq('id', currentUser.id);

    if (dbError) {
      return { ok: false, error: dbError.message || 'Unable to update profile' };
    }

    await supabaseClient.auth
      .updateUser({
        data: {
          full_name: cleanName,
          wilaya: input.wilaya.trim() || null,
          country: input.country.trim() || 'Algeria',
          preferred_locale: input.preferredLocale,
        },
      })
      .catch(() => {});

    return {
      ok: true,
      user: {
        ...currentUser,
        fullName: cleanName,
        wilaya: input.wilaya.trim() || null,
        country: input.country.trim() || 'Algeria',
        phone: input.phone.trim() || null,
        bio: input.bio.trim() || null,
        preferredLocale: input.preferredLocale,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Save updated profile information (name, wilaya, phone, language preference).
export async function updateUserProfile(
  input: UpdateProfileInput,
  currentUser: UserProfile | null,
  token: string | null,
  supabaseClient: SupabaseClient | null
): Promise<AuthActionResult> {
  if (!currentUser && !token) {
    return { ok: false, error: 'Not authenticated' };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetchWithTimeout('/api/profile', {
      method: 'PATCH',
      headers,
      body: JSON.stringify(input),
    });
    const { data, nonJsonError } = await parseJsonSafely<{ user?: UserProfile; error?: string }>(
      res
    );

    if (res.ok && data?.user) {
      return { ok: true, user: data.user };
    }

    if (
      shouldFallbackToDirectSupabase(res, { data, nonJsonError }) ||
      (res.ok && !data?.user)
    ) {
      const direct = await updateProfileDirectlyInSupabase(input, currentUser, supabaseClient);
      if (direct) return direct;
    }

    return { ok: false, error: data?.error || nonJsonError || 'Unable to update profile' };
  } catch (err) {
    const direct = await updateProfileDirectlyInSupabase(input, currentUser, supabaseClient);
    if (direct) return direct;

    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline()),
    };
  }
}

// Start a demo preview session for university jury testing (Donor, Beneficiary, Organizer, Admin).
export async function startPreviewRoleSession(role: UserRole): Promise<AuthActionResult> {
  try {
    const res = await fetchWithTimeout('/api/auth/preview-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ role }),
    });
    const { data, nonJsonError } = await parseJsonSafely<{
      token?: string;
      user?: UserProfile;
      error?: string;
    }>(res);

    if (!res.ok || !data?.user) {
      return { ok: false, error: data?.error || nonJsonError || 'Preview unavailable' };
    }
    return {
      ok: true,
      user: data.user,
      token: data.token || null,
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline()),
    };
  }
}

// Send a password reset link to the user's email address.
export async function sendPasswordResetEmail(
  email: string,
  supabaseClient: SupabaseClient | null,
  isSupabaseConfigured: boolean
): Promise<AuthActionResult> {
  const normalizedEmail = normalizeEmail(email);
  const supabaseHost = isSupabaseConfigured ? getSupabaseProjectHost() : null;

  try {
    if (isSupabaseConfigured && supabaseClient) {
      const redirectTo = resolvePasswordResetRedirectUrl(
        getCurrentOrigin(),
        getConfiguredPublicSiteUrl(),
        '/reset-password'
      );

      const { error } = await supabaseClient.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo,
      });

      if (error) {
        return { ok: false, error: mapSupabaseAuthError(error, supabaseHost) };
      }

      return {
        ok: true,
        message:
          'If an account is registered with this email address, a password recovery link has been sent. Please check your inbox and spam folder.',
      };
    }

    const res = await fetchWithTimeout('/api/auth/forgot-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email: normalizedEmail }),
    });

    const { data, nonJsonError } = await parseJsonSafely<{
      ok?: boolean;
      message?: string;
      error?: string;
    }>(res);

    if (res.ok && data?.ok) {
      return {
        ok: true,
        message:
          data.message ||
          'If an account is registered with this email address, a password recovery link has been sent. Please check your inbox and spam folder.',
      };
    }

    return {
      ok: false,
      error:
        data?.error || nonJsonError || 'Unable to send password recovery email right now.',
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Save a new password after the user opens a Supabase password recovery link.
export async function saveNewPasswordFromRecovery(
  newPassword: string,
  isPasswordRecovery: boolean,
  supabaseClient: SupabaseClient | null,
  isSupabaseConfigured: boolean
): Promise<AuthActionResult> {
  if (!isSupabaseConfigured || !supabaseClient) {
    return {
      ok: false,
      error: 'Password reset requires Supabase Authentication to be configured.',
    };
  }

  const supabaseHost = getSupabaseProjectHost();
  try {
    const { data: sessionData, error: sessionErr } = await supabaseClient.auth.getSession();
    const activeSession = sessionData.session;
    const hasValidRecoverySession = Boolean(
      activeSession && (isPasswordRecovery || isRecoveryAccessToken(activeSession.access_token))
    );

    if (sessionErr || !hasValidRecoverySession) {
      return {
        ok: false,
        error:
          'Your recovery session is missing or has expired. Please request a new password reset link.',
      };
    }

    const { error: updateErr } = await supabaseClient.auth.updateUser({
      password: newPassword,
    });

    if (updateErr) {
      return { ok: false, error: mapSupabaseAuthError(updateErr, supabaseHost) };
    }

    await logoutUser(supabaseClient);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Change the password for a user who is currently signed in (verifies current password first).
export async function changeCurrentUserPassword(
  currentPassword: string,
  newPassword: string,
  user: UserProfile | null,
  token: string | null,
  supabaseClient: SupabaseClient | null,
  isSupabaseConfigured: boolean
): Promise<AuthActionResult> {
  if (!user && !token) {
    return { ok: false, error: 'Authentication required.' };
  }
  if (!currentPassword) {
    return { ok: false, error: 'Current password is required.' };
  }
  if (newPassword.length < 8) {
    return { ok: false, error: 'New password must be at least 8 characters.' };
  }

  const supabaseHost = isSupabaseConfigured ? getSupabaseProjectHost() : null;
  try {
    if (isSupabaseConfigured && supabaseClient && user?.email) {
      const { data: verifyData, error: verifyErr } = await supabaseClient.auth.signInWithPassword({
        email: normalizeEmail(user.email),
        password: currentPassword,
      });

      if (verifyErr || !verifyData.session) {
        return {
          ok: false,
          error: verifyErr
            ? mapSupabaseAuthError(verifyErr, supabaseHost)
            : 'Current password is incorrect.',
        };
      }

      const { error: updateErr } = await supabaseClient.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        return { ok: false, error: mapSupabaseAuthError(updateErr, supabaseHost) };
      }

      return { ok: true, token: verifyData.session.access_token };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetchWithTimeout('/api/auth/change-password', {
      method: 'POST',
      headers,
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const { data, nonJsonError } = await parseJsonSafely<{ ok?: boolean; error?: string }>(res);

    if (!res.ok || nonJsonError || !data?.ok) {
      return {
        ok: false,
        error: data?.error || nonJsonError || 'Unable to change password right now.',
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: classifyNetworkFailure(err, isBrowserOffline(), supabaseHost),
    };
  }
}

// Sign out from both the Express cookie session and the Supabase browser session.
export async function logoutUser(supabaseClient: SupabaseClient | null): Promise<void> {
  await Promise.allSettled([
    fetchWithTimeout('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    }),
    supabaseClient ? supabaseClient.auth.signOut() : Promise.resolve(),
  ]);
}

// Check whether the initial Platform Owner (Super Admin) account has been claimed.
export async function fetchOwnerSetupStatus(): Promise<OwnerSetupStatus | null> {
  try {
    const res = await fetch('/api/auth/owner-setup-status');
    if (!res.ok) return null;
    const parsed = await parseJsonSafely<OwnerSetupStatus>(res);
    const data = parsed.data;
    if (data && typeof data.supabaseConfigured === 'boolean') {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

// Claim and initialize the Platform Owner Super Admin account during first-time setup.
export async function claimOwnerAccount(payload: {
  email: string;
  fullName: string;
  password: string;
  setupPasscode?: string;
}): Promise<AuthActionResult> {
  try {
    const res = await fetch('/api/auth/owner-setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonSafely<{
      token?: string;
      user?: UserProfile;
      error?: string;
    }>(res);
    if (!res.ok || parsed.nonJsonError) {
      return {
        ok: false,
        error: parsed.data?.error || parsed.nonJsonError || 'Owner setup failed.',
      };
    }
    return {
      ok: true,
      token: parsed.data?.token || null,
      user: parsed.data?.user,
    };
  } catch {
    return { ok: false, error: 'Network error during owner setup.' };
  }
}
