import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PUBLIC_CAMPAIGN_STATUSES,
  acceptAdminInvitationForUser,
  addAuditLog,
  addNotification,
  adminUpdateUser,
  claimPlatformOwnerPassword,
  createAdminInvitation,
  createAssistanceRequestRecord,
  createBeneficiaryTransfer,
  createCampaign,
  createCampaignUpdate,
  createDonation,
  createFeedback,
  createFraudReport,
  createSupportMessage,
  createUser,
  deleteFeedback,
  deleteRejectedCampaign,
  ensurePreviewAdminRole,
  findAdminInvitationByTokenHash,
  findAdminRoleByEmailOrUserId,
  findAdminRoleById,
  findStoredUserById,
  findUserByEmail,
  findUserById,
  getAssistanceRequestCount,
  getCampaignById,
  getDb,
  getNextCampaignSequence,
  getPlatformImpactStats,
  getPlatformOwnerEmail,
  getPrivateRequestById,
  isOwnerPasswordClaimed,
  listAdminInvitations,
  listAdminRoles,
  listAllCampaigns,
  listAllDonations,
  listAllFeedback,
  listAllUsers,
  listAssistanceRequestsByUser,
  listAssistanceRequestsForAdmin,
  listAuditLogs,
  listBeneficiaryTransfers,
  listCampaignDocuments,
  listCampaignUpdates,
  listDonationsByDonor,
  listFraudReports,
  listNotificationsForUser,
  listOrganizerCampaigns,
  listPublicCampaigns,
  listPublicDonationsForCampaign,
  listRecentApprovedRequestsPublic,
  listTransfersForBeneficiary,
  markNotificationRead,
  rejectAssistanceRequest,
  removeAdminRoleRecord,
  revokeAdminInvitation,
  touchAdminActivity,
  updateAdminRoleRecord,
  updateBeneficiaryTransferStatus,
  updateCampaignStatus,
  updateFeedbackStatus,
  updateFraudReportStatus,
  updateUserPasswordHash,
  updateUserProfile,
  upsertMirroredAdminInvitation,
  upsertMirroredAdminRole,
  upsertMirroredAssistanceRequest,
  upsertMirroredCampaign,
  upsertMirroredUser,
  verifyAssistanceRequestAndPublish,
} from './server/db.ts';
import {
  buildAssistanceSupabasePayloads,
  classifySupabaseAssistanceError,
  generateUniqueAssistanceTicket,
  resolveValidSupabaseUserUuid,
} from './server/assistance.ts';
import {
  createSignedInviteToken,
  deriveServerSecret,
  hashInviteToken,
  isSupabaseDuplicateUserError,
  mapSupabaseAdminInvitationRow,
  mapSupabaseAdminRoleRow,
  mergeAdminInvitations,
  mergeAdminRoles,
  normalizeInviteToken,
  verifySignedInviteToken,
} from './server/admin-invites.ts';
import { getPaymentGatewayStatuses, prepareDonationPayment } from './server/payments.ts';
import {
  createServerSupabaseAdmin,
  createServerSupabaseAnon,
  createServerSupabaseForToken,
  createServerSupabaseImplicitAnon,
  getServerSupabaseUrl,
  isServerSupabaseAnonConfigured,
  isServerSupabaseConfigured,
} from './src/lib/supabase/server.ts';
import { mergeCampaignCollections } from './src/lib/vercel-routing.ts';
import {
  ALL_ADMIN_PERMISSIONS,
  buildSupabaseUserProfile,
  hasAdminPermission,
  isStaffRole,
  normalizeEmail,
  resolveEffectivePermissions,
  sanitizePermissionsForRole,
  validateAdminMutationGuard,
} from './src/lib/admin-rbac.ts';
import {
  ALLOWED_FEEDBACK_STATUSES,
  ALLOWED_PAYMENT_METHODS,
  ALLOWED_PAYOUT_METHODS,
  ALLOWED_TRANSFER_STATUSES,
  DEMO_TRANSFER_NOTICE,
  FEEDBACK_MESSAGE_MAX_LENGTH,
  FEEDBACK_NAME_MAX_LENGTH,
  escapeCsvCell,
  generateAnonymizedCaseCode,
  getPasswordStrength,
  isValidEmail,
  maskAccountNumber,
  runPreliminaryCampaignChecks,
  validateAssistanceRequest,
  validateBeneficiaryTransferInput,
  validateCampaignInput,
  validateFeedbackInput,
  validateLoginForm,
  validateRegistrationForm,
} from './src/lib/validation.ts';
import type {
  AccountStatus,
  AdminPermission,
  AdminStaffRole,
  CampaignUrgency,
  CaseCategory,
  CaseStatus,
  DonationPledgeRecord,
  DonationTypeFilter,
  FeedbackCategory,
  FeedbackRecord,
  FeedbackStatus,
  Locale,
  PaymentMethod,
  PaymentMode,
  PayoutMethod,
  PledgeKind,
  PledgeStatus,
  TransferStatus,
  UserProfile,
  UserRole,
  CampaignUpdateRecord,
  PublicBeneficiaryCase,
} from './src/types/database.ts';
import {
  isCampaignPubliclyActive,
  isUuidString,
  mapSupabaseCaseRow,
  normalizeCampaignIdParam,
} from './src/lib/campaigns.ts';
import { isRecoveryAccessToken } from './src/lib/auth-client.ts';

function isLocalhostHost(host: string): boolean {
  const clean = host.split(':')[0].trim().toLowerCase();
  return clean === 'localhost' || clean === '127.0.0.1' || clean === '::1';
}

function resolvePublicRequestOrigin(req: Request): string | undefined {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const safeForwardedHost = /^[A-Za-z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : '';
  const proto = isHttpsRequest(req) ? 'https' : 'http';

  if (safeForwardedHost && !isLocalhostHost(safeForwardedHost)) {
    return `${proto}://${safeForwardedHost}`;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  if (process.env.SITE_URL && !process.env.SITE_URL.includes('MY_APP_URL')) {
    return process.env.SITE_URL.replace(/\/+$/, '');
  }
  if (process.env.VITE_SITE_URL && !process.env.VITE_SITE_URL.includes('MY_APP_URL')) {
    return process.env.VITE_SITE_URL.replace(/\/+$/, '');
  }
  if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  return safeForwardedHost ? `${proto}://${safeForwardedHost}` : undefined;
}

async function findSupabaseAdminRoleRow(
  reader: NonNullable<ReturnType<typeof createServerSupabaseAdmin>>,
  userId: string,
  email: string
): Promise<Record<string, unknown> | null> {
  try {
    const byId = await reader
      .from('admin_roles')
      .select('*')
      .eq('user_id', userId)
      .limit(1);
    if (!byId.error && Array.isArray(byId.data) && byId.data.length > 0) {
      return byId.data[0] as Record<string, unknown>;
    }
    const normalized = normalizeEmail(email);
    if (normalized) {
      const byEmail = await reader
        .from('admin_roles')
        .select('*')
        .ilike('email', normalized)
        .limit(1);
      if (!byEmail.error && Array.isArray(byEmail.data) && byEmail.data.length > 0) {
        return byEmail.data[0] as Record<string, unknown>;
      }
    }
  } catch {
    // Fallback safely if admin_roles table or RLS is unavailable
  }
  return null;
}

async function findSupabaseAuthUserByEmail(
  supabaseAdmin: ReturnType<typeof createServerSupabaseAdmin>,
  email: string
): Promise<{
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
  created_at?: string;
} | null> {
  if (!supabaseAdmin) return null;
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return null;

  try {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (error || !data?.users) return null;
    const match = data.users.find((u) => normalizeEmail(u.email || '') === cleanEmail);
    return match
      ? (match as {
          id: string;
          email?: string;
          user_metadata?: Record<string, unknown>;
          app_metadata?: Record<string, unknown>;
          created_at?: string;
        })
      : null;
  } catch {
    return null;
  }
}

async function resolveAdminInvitationEverywhere(rawToken: string) {
  const cleanToken = normalizeInviteToken(rawToken);
  if (!cleanToken) return null;

  const tokenHash = hashInviteToken(cleanToken);
  const supabaseAdmin = createServerSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from('admin_invitations')
        .select('*')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (!error && data) {
        return (
          upsertMirroredAdminInvitation(data as Record<string, unknown>, tokenHash) ||
          mapSupabaseAdminInvitationRow(data as Record<string, unknown>)
        );
      }
    } catch (err) {
      console.error('Supabase admin invitation lookup fallback:', err);
    }
  }

  const localInvite = findAdminInvitationByTokenHash(tokenHash);
  if (localInvite) {
    return localInvite;
  }

  // Stateless cryptographic fallback when SQLite is cold or Supabase admin_invitations table is absent
  const verifiedSigned = verifySignedInviteToken(cleanToken, INVITE_SIGNING_SECRET);
  if (verifiedSigned) {
    return (
      upsertMirroredAdminInvitation(
        {
          id: verifiedSigned.id,
          email: verifiedSigned.email,
          full_name: verifiedSigned.fullName,
          assigned_role: verifiedSigned.assignedRole,
          permissions: verifiedSigned.permissions,
          status: verifiedSigned.status,
          invited_by_email: verifiedSigned.invitedByEmail,
          expires_at: verifiedSigned.expiresAt,
          accepted_at: verifiedSigned.acceptedAt,
          created_at: verifiedSigned.createdAt,
        },
        tokenHash
      ) || verifiedSigned
    );
  }

  return null;
}

async function loadMergedAdminManagementData() {
  let admins = listAdminRoles();
  let invitations = listAdminInvitations();

  const supabaseAdmin = createServerSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      const [rolesRes, invitesRes] = await Promise.all([
        supabaseAdmin
          .from('admin_roles')
          .select('*')
          .order('is_platform_owner', { ascending: false })
          .order('added_at', { ascending: false })
          .limit(200),
        supabaseAdmin
          .from('admin_invitations')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      if (!rolesRes.error && Array.isArray(rolesRes.data)) {
        const remoteRoles = rolesRes.data.map((row) => {
          const rec = row as Record<string, unknown>;
          return upsertMirroredAdminRole(rec) || mapSupabaseAdminRoleRow(rec);
        });
        admins = mergeAdminRoles(remoteRoles, admins);
      } else {
        // Fallback: reconstruct delegated admins from trusted Auth app_metadata when admin_roles table is absent
        const { data: usersPage } = await supabaseAdmin.auth.admin.listUsers({
          page: 1,
          perPage: 200,
        });
        if (usersPage?.users) {
          const authRoles = usersPage.users
            .filter((u) => {
              const role = (u.app_metadata as Record<string, unknown> | undefined)?.admin_role;
              return role === 'admin' || role === 'moderator';
            })
            .map((u) => {
              const appMeta = (u.app_metadata || {}) as Record<string, unknown>;
              const userMeta = (u.user_metadata || {}) as Record<string, unknown>;
              const rec: Record<string, unknown> = {
                id: u.id,
                user_id: u.id,
                email: normalizeEmail(u.email || ''),
                full_name: String(userMeta.full_name || u.email || 'Administrator'),
                admin_role: appMeta.admin_role,
                permissions: appMeta.admin_permissions,
                is_active: appMeta.admin_active !== false,
                is_platform_owner: false,
                invited_by: appMeta.invited_by || getPlatformOwnerEmail(),
                added_at: u.created_at || new Date().toISOString(),
              };
              return upsertMirroredAdminRole(rec) || mapSupabaseAdminRoleRow(rec);
            });
          if (authRoles.length > 0) {
            admins = mergeAdminRoles(authRoles, admins);
          }
        }
      }

      if (!invitesRes.error && Array.isArray(invitesRes.data)) {
        const remoteInvites = invitesRes.data.map((row) => {
          const rec = row as Record<string, unknown>;
          return upsertMirroredAdminInvitation(rec) || mapSupabaseAdminInvitationRow(rec);
        });
        invitations = mergeAdminInvitations(remoteInvites, invitations);
      }
    } catch (err) {
      console.error('Supabase admin management overview sync fallback:', err);
    }
  }

  return { admins, invitations };
}

async function resolveAdminRoleEverywhere(id: string) {
  const local = findAdminRoleById(id);
  if (local) return local;

  const supabaseAdmin = createServerSupabaseAdmin();
  if (supabaseAdmin && isUuidString(id)) {
    try {
      const { data, error } = await supabaseAdmin
        .from('admin_roles')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!error && data) {
        return (
          upsertMirroredAdminRole(data as Record<string, unknown>) ||
          mapSupabaseAdminRoleRow(data as Record<string, unknown>)
        );
      }

      const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(id);
      const u = userRes?.user;
      const appMeta = (u?.app_metadata || {}) as Record<string, unknown>;
      if (u && (appMeta.admin_role === 'admin' || appMeta.admin_role === 'moderator')) {
        const userMeta = (u.user_metadata || {}) as Record<string, unknown>;
        return upsertMirroredAdminRole({
          id: u.id,
          user_id: u.id,
          email: normalizeEmail(u.email || ''),
          full_name: String(userMeta.full_name || u.email || 'Administrator'),
          admin_role: appMeta.admin_role,
          permissions: appMeta.admin_permissions,
          is_active: appMeta.admin_active !== false,
          is_platform_owner: false,
          invited_by: appMeta.invited_by || getPlatformOwnerEmail(),
          added_at: u.created_at || new Date().toISOString(),
        });
      }
    } catch {
      // Fallback to null
    }
  }

  return null;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.NOW_REGION);
const PORT = Number(process.env.PORT) || 3000;
const TOKEN_SECRET = deriveServerSecret('session');
const INVITE_SIGNING_SECRET = deriveServerSecret('admin-invite');

const UPLOADS_BASE_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'sadaqati-data', 'uploads')
  : path.resolve(__dirname, 'data', 'uploads');
const PUBLIC_UPLOADS_DIR = path.join(UPLOADS_BASE_DIR, 'public');
const PRIVATE_UPLOADS_DIR = path.join(UPLOADS_BASE_DIR, 'private');
fs.mkdirSync(PUBLIC_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_UPLOADS_DIR, { recursive: true });

// Simple bounded in-memory rate limiter for anonymous public feedback submissions
const FEEDBACK_RATE_WINDOW_MS = 15 * 60 * 1000;
const FEEDBACK_RATE_MAX_REQUESTS = 15;
const feedbackRateBuckets = new Map<string, number[]>();

function isFeedbackRateLimited(ipKey: string): boolean {
  const now = Date.now();
  if (feedbackRateBuckets.size > 1000) {
    for (const [key, timestamps] of feedbackRateBuckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < FEEDBACK_RATE_WINDOW_MS);
      if (fresh.length === 0) feedbackRateBuckets.delete(key);
      else feedbackRateBuckets.set(key, fresh);
    }
  }
  const existing = (feedbackRateBuckets.get(ipKey) || []).filter(
    (t) => now - t < FEEDBACK_RATE_WINDOW_MS
  );
  if (existing.length >= FEEDBACK_RATE_MAX_REQUESTS) {
    feedbackRateBuckets.set(ipKey, existing);
    return true;
  }
  existing.push(now);
  feedbackRateBuckets.set(ipKey, existing);
  return false;
}

const PASSWORD_RESET_RATE_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_RESET_RATE_MAX_REQUESTS = 8;
const passwordResetRateBuckets = new Map<string, number[]>();

function isPasswordResetRateLimited(ipKey: string): boolean {
  const now = Date.now();
  if (passwordResetRateBuckets.size > 1000) {
    for (const [key, timestamps] of passwordResetRateBuckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < PASSWORD_RESET_RATE_WINDOW_MS);
      if (fresh.length === 0) passwordResetRateBuckets.delete(key);
      else passwordResetRateBuckets.set(key, fresh);
    }
  }
  const existing = (passwordResetRateBuckets.get(ipKey) || []).filter(
    (t) => now - t < PASSWORD_RESET_RATE_WINDOW_MS
  );
  if (existing.length >= PASSWORD_RESET_RATE_MAX_REQUESTS) {
    passwordResetRateBuckets.set(ipKey, existing);
    return true;
  }
  existing.push(now);
  passwordResetRateBuckets.set(ipKey, existing);
  return false;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  adminPermissions?: AdminPermission[];
  isPlatformOwner?: boolean;
  fullName: string;
  wilaya: string | null;
  country: string;
  preferredLocale: Locale;
  organizerApproved: boolean;
  exp: number;
}

function signSessionToken(profile: UserProfile): string {
  const payload: SessionPayload = {
    userId: profile.id,
    email: profile.email,
    role: profile.role,
    adminPermissions: profile.adminPermissions,
    isPlatformOwner: profile.isPlatformOwner,
    fullName: profile.fullName,
    wilaya: profile.wilaya,
    country: profile.country,
    preferredLocale: profile.preferredLocale,
    organizerApproved: profile.organizerApproved,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const SESSION_COOKIE_NAME = 'sadaqati_session';

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || xfProto.includes('https');
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=43200',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isSameOriginCookieMutationAllowed(req: Request): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    return true;
  }
  if (String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const rawForwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const expectedHost = rawForwardedHost.split(',')[0].trim().toLowerCase();
  if (!expectedHost) return false;
  const originHeader = req.headers.origin || req.headers.referer;
  if (!originHeader) return false;
  try {
    const originHost = new URL(String(originHeader)).host.toLowerCase();
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

function extractRequestToken(req: Request): { token: string; source: 'bearer' | 'cookie' } | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return { token, source: 'bearer' };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim();
  if (cookieToken) {
    if (!isSameOriginCookieMutationAllowed(req)) {
      return null;
    }
    return { token: cookieToken, source: 'cookie' };
  }
  return null;
}

interface AuthenticatedRequest extends Request {
  sessionUser?: SessionPayload;
  sessionToken?: string;
}

async function resolveSession(req: Request): Promise<SessionPayload | null> {
  const extracted = extractRequestToken(req);
  if (!extracted) {
    return null;
  }
  const { token } = extracted;

  const ownerEmail = getPlatformOwnerEmail();
  const localSession = verifySessionToken(token);
  if (localSession) {
    const dbUser = findUserById(localSession.userId);
    if (dbUser) {
      if (dbUser.accountStatus === 'suspended') return null;

      let effectiveRole = dbUser.role;
      let adminPermissions = dbUser.adminPermissions;
      let isPlatformOwner = Boolean(dbUser.isPlatformOwner);

      if (isStaffRole(effectiveRole)) {
        const adminRow = findAdminRoleByEmailOrUserId(dbUser.email, dbUser.id);
        if (adminRow) {
          if (!adminRow.isActive) {
            return null;
          }
          effectiveRole = adminRow.adminRole;
          adminPermissions = adminRow.permissions;
          isPlatformOwner = adminRow.isPlatformOwner;
        }
        if (effectiveRole === 'super_admin' && normalizeEmail(dbUser.email) !== ownerEmail) {
          effectiveRole = 'admin';
          isPlatformOwner = false;
          adminPermissions = resolveEffectivePermissions('admin');
        }
      }

      return {
        ...localSession,
        email: dbUser.email,
        role: effectiveRole,
        adminPermissions,
        isPlatformOwner,
        fullName: dbUser.fullName,
        wilaya: dbUser.wilaya,
        country: dbUser.country,
        preferredLocale: dbUser.preferredLocale,
        organizerApproved: dbUser.organizerApproved,
      };
    }
    return localSession;
  }

  if (isRecoveryAccessToken(token)) {
    return null;
  }

  const supabaseVerifier = createServerSupabaseAdmin() || createServerSupabaseAnon();
  if (supabaseVerifier) {
    try {
      const { data, error } = await supabaseVerifier.auth.getUser(token);
      if (!error && data.user) {
        const userEmail = normalizeEmail(data.user.email || '');
        const supabaseAdmin = createServerSupabaseAdmin();
        const profileReader = supabaseAdmin || createServerSupabaseForToken(token);
        let profileRow: Record<string, unknown> | null = null;
        let adminRoleRow: Record<string, unknown> | null = null;

        if (profileReader) {
          const [profRes, adminRow] = await Promise.all([
            profileReader
              .from('profiles')
              .select('role, full_name, wilaya, country, preferred_locale, organizer_approved, account_status')
              .eq('id', data.user.id)
              .maybeSingle(),
            findSupabaseAdminRoleRow(profileReader, data.user.id, userEmail),
          ]);
          profileRow = profRes.data;
          adminRoleRow = adminRow;
        }

        const resolved = buildSupabaseUserProfile({
          supaUser: data.user,
          profileRow,
          adminRoleRow,
          ownerEmail,
        });
        if (!resolved.profile) {
          return null;
        }

        return {
          userId: resolved.profile.id,
          email: resolved.profile.email,
          role: resolved.profile.role,
          adminPermissions: resolved.profile.adminPermissions,
          isPlatformOwner: resolved.profile.isPlatformOwner,
          fullName: resolved.profile.fullName,
          wilaya: resolved.profile.wilaya,
          country: resolved.profile.country,
          preferredLocale: resolved.profile.preferredLocale,
          organizerApproved: resolved.profile.organizerApproved,
          exp: Date.now() + 1000 * 60 * 60,
        };
      }
    } catch (err) {
      console.error('Supabase session verification error:', err);
    }
  }

  return null;
}

function requireAuth(allowedRoles?: UserRole[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const session = await resolveSession(req);
    if (!session) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (allowedRoles && !allowedRoles.includes(session.role)) {
      res.status(403).json({ error: 'Insufficient role permissions' });
      return;
    }
    req.sessionUser = session;
    next();
  };
}

function requirePermission(permission: AdminPermission) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const session = await resolveSession(req);
    if (!session) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!isStaffRole(session.role)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    if (!hasAdminPermission({ role: session.role, adminPermissions: session.adminPermissions }, permission)) {
      res.status(403).json({ error: `Permission denied: ${permission} is required.` });
      return;
    }
    touchAdminActivity(session.email);
    req.sessionUser = session;
    next();
  };
}

function requireSuperAdmin() {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const session = await resolveSession(req);
    if (!session) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const ownerEmail = getPlatformOwnerEmail();
    if (
      session.role !== 'super_admin' ||
      normalizeEmail(session.email) !== ownerEmail ||
      !session.isPlatformOwner
    ) {
      res.status(403).json({
        error: 'Forbidden: Only the Platform Owner (Super Administrator) can manage administrator accounts.',
      });
      return;
    }
    touchAdminActivity(session.email);
    req.sessionUser = session;
    next();
  };
}

function validateUploadMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

function mapSupabaseUpdateRow(row: Record<string, unknown>, fallbackCampaignId: string): CampaignUpdateRecord {
  return {
    id: String(row.id),
    campaignId: String(row.campaign_id || fallbackCampaignId),
    title: String(row.title || ''),
    body: String(row.body || ''),
    amountSpentDzd: Number(row.amount_spent_dzd || 0),
    documentName: row.document_name ? String(row.document_name) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

async function findCampaignAnywhere(rawId: string): Promise<PublicBeneficiaryCase | null> {
  const cleanId = normalizeCampaignIdParam(rawId);
  if (!cleanId) return null;

  const local = getCampaignById(cleanId);
  const supabaseClient = createServerSupabaseAdmin() || createServerSupabaseAnon();

  if (supabaseClient) {
    try {
      let row: Record<string, unknown> | null = null;
      if (isUuidString(cleanId)) {
        const { data } = await supabaseClient
          .from('beneficiary_cases')
          .select('*')
          .eq('id', cleanId)
          .maybeSingle();
        row = (data as Record<string, unknown> | null) ?? null;
      }

      if (!row) {
        const { data } = await supabaseClient
          .from('beneficiary_cases')
          .select('*')
          .eq('public_code', cleanId)
          .maybeSingle();
        row = (data as Record<string, unknown> | null) ?? null;
      }

      if (!row && cleanId.toUpperCase() !== cleanId) {
        const { data } = await supabaseClient
          .from('beneficiary_cases')
          .select('*')
          .eq('public_code', cleanId.toUpperCase())
          .maybeSingle();
        row = (data as Record<string, unknown> | null) ?? null;
      }

      if (!row && local?.publicCode && local.publicCode !== cleanId) {
        const { data } = await supabaseClient
          .from('beneficiary_cases')
          .select('*')
          .eq('public_code', local.publicCode)
          .maybeSingle();
        row = (data as Record<string, unknown> | null) ?? null;
      }

      if (row) {
        let updates: CampaignUpdateRecord[] | undefined;
        try {
          const { data: updateRows } = await supabaseClient
            .from('campaign_updates')
            .select('*')
            .eq('campaign_id', String(row.id))
            .order('created_at', { ascending: false });
          if (Array.isArray(updateRows)) {
            updates = updateRows.map((u) =>
              mapSupabaseUpdateRow(u as Record<string, unknown>, String(row!.id))
            );
          }
        } catch {
          updates = undefined;
        }

        const mapped = mapSupabaseCaseRow(row, updates);
        const mirrored = upsertMirroredCampaign(mapped);
        return {
          ...mirrored,
          updates:
            updates && updates.length > 0
              ? updates
              : mirrored.updates,
        };
      }
    } catch (err) {
      console.error('Supabase campaign lookup error:', err);
    }
  }

  return local;
}

async function syncCampaignToSupabase(campaign: PublicBeneficiaryCase | null | undefined): Promise<void> {
  if (!campaign) return;
  const supabaseAdmin = createServerSupabaseAdmin();
  if (!supabaseAdmin) return;

  try {
    await supabaseAdmin.from('beneficiary_cases').upsert(
      {
        public_code: campaign.publicCode,
        organizer_id: isUuidString(campaign.organizerId) ? campaign.organizerId : null,
        organizer_name: campaign.organizerName || 'Sadaqati Verified Desk',
        category: campaign.category,
        country: campaign.country || 'Algeria',
        wilaya: campaign.wilaya,
        urgency: campaign.urgency,
        donation_type: campaign.donationType,
        title_en: campaign.title.en,
        title_fr: campaign.title.fr,
        title_ar: campaign.title.ar,
        summary_en: campaign.summary.en,
        summary_fr: campaign.summary.fr,
        summary_ar: campaign.summary.ar,
        target_amount_dzd: Math.max(1, Math.round(campaign.targetAmountDzd)),
        pledged_amount_dzd: Math.max(0, Math.round(campaign.pledgedAmountDzd)),
        household_dependents: Math.max(1, Math.round(campaign.householdDependents || 1)),
        beneficiaries_helped: Math.max(
          1,
          Math.round(campaign.beneficiariesHelped || campaign.householdDependents || 1)
        ),
        status: campaign.status,
        is_featured: Boolean(campaign.isFeatured),
        auto_check_score: campaign.autoCheckScore ?? 95,
        verification_notes: campaign.verificationNotes || null,
        document_count: campaign.documentCount ?? 0,
        image_url: campaign.imageUrl || null,
        verified_at: campaign.verifiedAt ? new Date(campaign.verifiedAt).toISOString() : new Date().toISOString(),
      },
      { onConflict: 'public_code' }
    );
  } catch (err) {
    console.error('Supabase campaign sync fallback:', err);
  }
}

export async function createApiApp(options: { mountFrontend?: boolean } = {}) {
  // Initialize SQLite persistent store & seed data
  getDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '3mb' }));

  // Origin-verified CORS & preflight handling for Vercel preview/production & custom domains
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
          .split(',')[0]
          .trim()
          .toLowerCase();
        const configuredHosts = new Set<string>();
        if (forwardedHost) configuredHosts.add(forwardedHost);
        if (process.env.VERCEL_URL) configuredHosts.add(process.env.VERCEL_URL.toLowerCase());
        if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
          configuredHosts.add(process.env.VERCEL_PROJECT_PRODUCTION_URL.toLowerCase());
        }
        if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
          try {
            configuredHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
          } catch {
            // ignore invalid APP_URL
          }
        }
        if (configuredHosts.has(originHost)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
          res.setHeader(
            'Access-Control-Allow-Headers',
            'Content-Type, Authorization, X-Requested-With'
          );
        }
      } catch {
        // ignore invalid origin header
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // 1. Health & gateway readiness (never exposes secret keys)
  app.get('/api/health', (_req, res) => {
    const supaUrl = getServerSupabaseUrl();
    let supabaseUrlHost: string | null = null;
    if (supaUrl) {
      try {
        supabaseUrlHost = new URL(supaUrl).host;
      } catch {
        supabaseUrlHost = null;
      }
    }
    res.json({
      ok: true,
      runtime: IS_VERCEL ? 'vercel' : 'node',
      dbEngine: IS_VERCEL && isServerSupabaseConfigured() ? 'supabase+sqlite-cache' : 'sqlite',
      supabaseConfigured: isServerSupabaseConfigured(),
      supabaseClientConfigured: isServerSupabaseAnonConfigured(),
      supabaseUrlHost,
      paymentGateways: getPaymentGatewayStatuses(),
    });
  });

  app.get('/api/payment-gateways', (_req, res) => {
    res.json({ gateways: getPaymentGatewayStatuses() });
  });

  // 2. Public verified & active campaigns + live platform totals + anonymized recent approvals
  app.get('/api/cases', async (_req, res) => {
    const localCases = listPublicCampaigns();
    let supaMapped: PublicBeneficiaryCase[] = [];

    const supabaseClient = createServerSupabaseAdmin() || createServerSupabaseAnon();
    if (supabaseClient) {
      try {
        const { data: supaRows } = await supabaseClient
          .from('beneficiary_cases')
          .select('*')
          .in('status', [...PUBLIC_CAMPAIGN_STATUSES])
          .order('created_at', { ascending: false });

        if (Array.isArray(supaRows)) {
          supaMapped = supaRows.map((raw) => {
            const mapped = mapSupabaseCaseRow(raw as Record<string, unknown>);
            return upsertMirroredCampaign(mapped);
          });
        }
      } catch (err) {
        console.error('Supabase public campaigns merge fallback:', err);
      }
    }

    const mergedCases = mergeCampaignCollections(localCases, supaMapped);
    const baseStats = getPlatformImpactStats();
    const stats =
      supaMapped.length > 0
        ? {
            ...baseStats,
            totalCollectedDzd: Math.max(
              baseStats.totalCollectedDzd,
              mergedCases.reduce((sum, c) => sum + c.pledgedAmountDzd, 0)
            ),
            verifiedCampaignsCount: Math.max(baseStats.verifiedCampaignsCount, mergedCases.length),
            completedCampaignsCount: Math.max(
              baseStats.completedCampaignsCount,
              mergedCases.filter(
                (c) =>
                  c.status === 'goal_reached' ||
                  c.status === 'funded' ||
                  c.status === 'transfer_completed'
              ).length
            ),
            beneficiariesHelpedCount: Math.max(
              baseStats.beneficiariesHelpedCount,
              mergedCases.reduce((sum, c) => sum + (c.beneficiariesHelped || c.householdDependents), 0)
            ),
            totalDonorsCount: Math.max(
              baseStats.totalDonorsCount,
              mergedCases.reduce((sum, c) => sum + (c.donorsCount || 0), 0)
            ),
          }
        : baseStats;

    res.json({
      cases: mergedCases,
      stats,
      updates: listCampaignUpdates(),
      recentApprovedRequests: listRecentApprovedRequestsPublic(6),
    });
  });

  // 2b. Single campaign detail (with updates, public donor list honoring anonymity, and document count)
  app.get('/api/cases/:id', async (req, res) => {
    const cleanId = normalizeCampaignIdParam(req.params.id);
    if (!cleanId) {
      res.status(400).json({ error: 'Campaign ID is required.', code: 'INVALID_CAMPAIGN_ID' });
      return;
    }

    const campaign = await findCampaignAnywhere(cleanId);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.', code: 'CAMPAIGN_NOT_FOUND' });
      return;
    }

    const session = await resolveSession(req);
    const isAdminOrOwner = Boolean(
      session &&
        (isStaffRole(session.role) || (campaign.organizerId && session.userId === campaign.organizerId))
    );
    const isPubliclyActive = isCampaignPubliclyActive(campaign.status);

    if (!isPubliclyActive && !isAdminOrOwner) {
      res.status(403).json({
        error: 'This campaign is currently inactive or unavailable for donations.',
        code: 'CAMPAIGN_INACTIVE',
        status: campaign.status,
      });
      return;
    }

    const localDonations = listPublicDonationsForCampaign(campaign.id).map((d) => ({
      id: d.id,
      receiptNumber: d.receiptNumber,
      donorDisplayName: d.isAnonymous ? 'Anonymous Donor' : d.donorDisplayName,
      isAnonymous: d.isAnonymous,
      amountDzd: d.amountDzd,
      pledgeKind: d.pledgeKind,
      paymentMethod: d.paymentMethod,
      status: d.status,
      message: d.message,
      createdAt: d.createdAt,
    }));

    const seenReceipts = new Set(localDonations.map((d) => d.receiptNumber));
    const donations = [...localDonations];

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        const { data: supaDonations } = await supabaseAdmin
          .from('donation_pledges')
          .select('id, receipt_number, donor_display_name, is_anonymous, amount_dzd, pledge_kind, payment_method, status, message, created_at')
          .eq('case_code', campaign.publicCode)
          .order('created_at', { ascending: false })
          .limit(40);
        if (Array.isArray(supaDonations)) {
          for (const row of supaDonations) {
            const rec = row as Record<string, unknown>;
            const receiptNumber = String(rec.receipt_number || rec.id);
            if (seenReceipts.has(receiptNumber)) continue;
            seenReceipts.add(receiptNumber);
            const isAnon = Boolean(rec.is_anonymous);
            donations.push({
              id: String(rec.id),
              receiptNumber,
              donorDisplayName: isAnon
                ? 'Anonymous Donor'
                : String(rec.donor_display_name || 'Donor'),
              isAnonymous: isAnon,
              amountDzd: Number(rec.amount_dzd || 0),
              pledgeKind: String(rec.pledge_kind || 'zakat') as PledgeKind,
              paymentMethod: String(rec.payment_method || 'cib') as PaymentMethod,
              status: String(rec.status || 'recorded') as PledgeStatus,
              message: rec.message ? String(rec.message) : null,
              createdAt: String(rec.created_at || new Date().toISOString()),
            });
          }
        }
      } catch (err) {
        console.error('Supabase public campaign donations fallback:', err);
      }
    }

    const documents = isAdminOrOwner ? listCampaignDocuments(campaign.id) : [];

    res.json({
      campaign,
      donations,
      documents,
      isInactiveForDonation: !isPubliclyActive,
    });
  });

  // 2c. Dedicated Transparency & Accountability endpoint
  app.get('/api/transparency', async (_req, res) => {
    const localCampaigns = listPublicCampaigns();
    let campaigns = localCampaigns;
    let updates = listCampaignUpdates();
    let recentDonations = listAllDonations()
      .slice(0, 15)
      .map((d) => ({
        id: d.id,
        receiptNumber: d.receiptNumber,
        donorDisplayName: d.isAnonymous ? 'Anonymous Donor' : d.donorDisplayName,
        caseCode: d.caseCode,
        amountDzd: d.amountDzd,
        pledgeKind: d.pledgeKind,
        paymentMethod: d.paymentMethod,
        status: d.status,
        createdAt: d.createdAt,
      }));

    const supabaseClient = createServerSupabaseAdmin() || createServerSupabaseAnon();
    if (supabaseClient) {
      try {
        const { data: supaRows } = await supabaseClient
          .from('beneficiary_cases')
          .select('*')
          .in('status', [...PUBLIC_CAMPAIGN_STATUSES])
          .order('created_at', { ascending: false });
        if (Array.isArray(supaRows) && supaRows.length > 0) {
          const supaMapped = supaRows.map((raw) =>
            upsertMirroredCampaign(mapSupabaseCaseRow(raw as Record<string, unknown>))
          );
          campaigns = mergeCampaignCollections(localCampaigns, supaMapped);
        }

        const { data: supaUpdates } = await supabaseClient
          .from('campaign_updates')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(25);
        if (Array.isArray(supaUpdates) && supaUpdates.length > 0) {
          const seenUpd = new Set(updates.map((u) => u.id));
          for (const row of supaUpdates) {
            const rec = row as Record<string, unknown>;
            const id = String(rec.id);
            if (!seenUpd.has(id)) {
              updates = [mapSupabaseUpdateRow(rec, String(rec.campaign_id || '')), ...updates];
              seenUpd.add(id);
            }
          }
        }
      } catch (err) {
        console.error('Supabase transparency sync fallback:', err);
      }
    }

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        const { data: supaDon } = await supabaseAdmin
          .from('donation_pledges')
          .select(
            'id, receipt_number, donor_display_name, is_anonymous, case_code, amount_dzd, pledge_kind, payment_method, status, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(15);
        if (Array.isArray(supaDon) && supaDon.length > 0) {
          const seenRcpt = new Set(recentDonations.map((d) => d.receiptNumber));
          for (const row of supaDon) {
            const rec = row as Record<string, unknown>;
            const receiptNumber = String(rec.receipt_number || rec.id);
            if (!seenRcpt.has(receiptNumber)) {
              seenRcpt.add(receiptNumber);
              recentDonations.push({
                id: String(rec.id),
                receiptNumber,
                donorDisplayName: Boolean(rec.is_anonymous)
                  ? 'Anonymous Donor'
                  : String(rec.donor_display_name || 'Donor'),
                caseCode: String(rec.case_code || 'CASE'),
                amountDzd: Number(rec.amount_dzd || 0),
                pledgeKind: String(rec.pledge_kind || 'zakat') as PledgeKind,
                paymentMethod: String(rec.payment_method || 'cib') as PaymentMethod,
                status: String(rec.status || 'recorded') as PledgeStatus,
                createdAt: String(rec.created_at || new Date().toISOString()),
              });
            }
          }
          recentDonations = recentDonations
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 15);
        }
      } catch (err) {
        console.error('Supabase transparency donations fallback:', err);
      }
    }

    const baseStats = getPlatformImpactStats();
    const stats = {
      ...baseStats,
      totalCollectedDzd: Math.max(
        baseStats.totalCollectedDzd,
        campaigns.reduce((sum, c) => sum + c.pledgedAmountDzd, 0)
      ),
      verifiedCampaignsCount: Math.max(baseStats.verifiedCampaignsCount, campaigns.length),
      beneficiariesHelpedCount: Math.max(
        baseStats.beneficiariesHelpedCount,
        campaigns.reduce((sum, c) => sum + (c.beneficiariesHelped || c.householdDependents), 0)
      ),
    };

    const auditTrail = listAuditLogs(20).map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      summary: log.summary,
      createdAt: log.createdAt,
    }));

    res.json({
      stats,
      campaigns,
      updates,
      recentDonations,
      auditTrail,
    });
  });

  // 3. Secure File Upload (images -> public/images, verification docs -> private/)
  app.post('/api/uploads', async (req, res) => {
    const scope = req.body?.scope === 'public_image' ? 'public_image' : 'private_doc';
    const session = await resolveSession(req);
    if (scope === 'public_image' && !session) {
      res.status(401).json({ error: 'Authentication required to upload campaign images.' });
      return;
    }

    const mimeType = String(req.body?.mimeType || '');
    const base64Data = String(req.body?.base64Data || '');
    const allowedMimes =
      scope === 'public_image'
        ? ['image/jpeg', 'image/png', 'image/webp']
        : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

    if (!allowedMimes.includes(mimeType)) {
      res.status(400).json({ error: 'Unsupported file format.' });
      return;
    }

    const cleanedBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanedBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be between 1 byte and 2 MB.' });
      return;
    }

    if (!validateUploadMagicBytes(buffer, mimeType)) {
      res.status(400).json({ error: 'File signature does not match declared file type.' });
      return;
    }

    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'application/pdf': '.pdf',
    };
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${extMap[mimeType]}`;
    const targetDir = scope === 'public_image' ? PUBLIC_UPLOADS_DIR : PRIVATE_UPLOADS_DIR;
    const resolved = path.resolve(targetDir, filename);
    if (!resolved.startsWith(targetDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(resolved, buffer);
    res.status(201).json({
      filename,
      url:
        scope === 'public_image'
          ? `/api/uploads/public/${filename}`
          : `/api/uploads/private/${filename}`,
      mimeType,
    });
  });

  app.get('/api/uploads/public/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(PUBLIC_UPLOADS_DIR, filename);
    if (!resolved.startsWith(PUBLIC_UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  app.get(
    '/api/uploads/private/:filename',
    requireAuth(['super_admin', 'admin', 'moderator', 'organizer']),
    (req: AuthenticatedRequest, res) => {
      const user = req.sessionUser!;
      if (isStaffRole(user.role) && !hasAdminPermission(user, 'verify_documents')) {
        res.status(403).json({ error: 'Permission verify_documents required.' });
        return;
      }
      const filename = req.params.filename;
      if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
        res.status(400).json({ error: 'Invalid filename.' });
        return;
      }
    const resolved = path.resolve(PRIVATE_UPLOADS_DIR, filename);
    if (!resolved.startsWith(PRIVATE_UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // 4. Confidential assistance request submission
  app.post('/api/assistance-requests', async (req: AuthenticatedRequest, res) => {
    const session = await resolveSession(req);
    const body = req.body || {};
    const payoutMethod =
      body.payoutMethod && ALLOWED_PAYOUT_METHODS.includes(body.payoutMethod)
        ? (body.payoutMethod as PayoutMethod)
        : undefined;

    const country = body.country !== undefined ? String(body.country).trim() : undefined;
    const city = body.city !== undefined ? String(body.city).trim() : undefined;
    const rawWilaya = String(body.wilaya || '').trim();

    const payload = {
      applicantFullName:
        body.applicantFullName !== undefined ? String(body.applicantFullName).trim() : undefined,
      category: body.category,
      country,
      wilaya: rawWilaya || (country && country !== 'Algeria' ? country : ''),
      city,
      requestedAmountDzd: Number(body.requestedAmountDzd),
      householdSize: Number(body.householdSize),
      situationSummary: String(body.situationSummary || ''),
      privateContactEmail: String(body.privateContactEmail || ''),
      privateContactPhone: String(body.privateContactPhone || ''),
      payoutMethod,
      payoutAccountHolder:
        body.payoutAccountHolder !== undefined ? String(body.payoutAccountHolder).trim() : undefined,
      payoutAccountNumber:
        body.payoutAccountNumber !== undefined ? String(body.payoutAccountNumber).trim() : undefined,
      payoutBankName: body.payoutBankName ? String(body.payoutBankName).trim() : null,
      documentFilename: body.documentFilename ? String(body.documentFilename) : null,
    };

    const errors = validateAssistanceRequest(payload);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors });
      return;
    }

    const formattedLocation =
      country && country !== 'Algeria'
        ? city
          ? `${country} — ${city}`.slice(0, 120)
          : (payload.wilaya || country).slice(0, 120)
        : city
          ? `${payload.wilaya} — ${city}`.slice(0, 120)
          : payload.wilaya;

    let ticket = generateUniqueAssistanceTicket();
    const recordId = crypto.randomUUID();
    const validBeneficiaryUuid = resolveValidSupabaseUserUuid(session?.userId);
    let savedToSupabase = false;

    const reqToken = extractRequestToken(req)?.token;
    const supabaseAdmin = createServerSupabaseAdmin();
    let activeWriter =
      supabaseAdmin ||
      (reqToken ? createServerSupabaseForToken(reqToken) : null) ||
      createServerSupabaseAnon();

    if (activeWriter) {
      try {
        if (validBeneficiaryUuid && session && supabaseAdmin) {
          try {
            await supabaseAdmin.from('profiles').upsert(
              {
                id: validBeneficiaryUuid,
                role:
                  session.role === 'donor' ||
                  session.role === 'beneficiary' ||
                  session.role === 'organizer'
                    ? session.role
                    : 'beneficiary',
                full_name: session.fullName || payload.applicantFullName || 'Beneficiary',
                wilaya: session.wilaya || payload.wilaya,
                country: session.country || 'Algeria',
                preferred_locale: session.preferredLocale || 'ar',
              },
              { onConflict: 'id', ignoreDuplicates: true }
            );
          } catch {
            // Non-blocking profile ensure; FK retry below handles any remaining edge case
          }
        }

        const { coreRow, fullRow } = buildAssistanceSupabasePayloads({
          id: recordId,
          referenceTicket: ticket,
          beneficiaryUserId: validBeneficiaryUuid,
          applicantFullName: payload.applicantFullName || null,
          category: payload.category,
          wilaya: formattedLocation,
          requestedAmountDzd: payload.requestedAmountDzd,
          householdSize: payload.householdSize,
          situationSummary: payload.situationSummary,
          privateContactEmail: payload.privateContactEmail,
          privateContactPhone: payload.privateContactPhone,
          payoutMethod: payload.payoutMethod || null,
          payoutAccountHolder: payload.payoutAccountHolder || null,
          payoutAccountNumber: payload.payoutAccountNumber || null,
          payoutBankName: payload.payoutBankName || null,
          documentFilename: payload.documentFilename,
        });

        let candidateRow: Record<string, unknown> = { ...fullRow };
        let triedTokenWriter = activeWriter !== supabaseAdmin;

        for (let attempt = 0; attempt < 8; attempt += 1) {
          const { error } = await activeWriter.from('assistance_requests').insert(candidateRow);
          if (!error) {
            savedToSupabase = true;
            break;
          }

          const kind = classifySupabaseAssistanceError(error);
          if (kind === 'duplicate_ticket') {
            ticket = generateUniqueAssistanceTicket();
            candidateRow = { ...candidateRow, reference_ticket: ticket };
            continue;
          }
          if (kind === 'missing_column' || kind === 'check_violation') {
            candidateRow = {
              ...coreRow,
              reference_ticket: ticket,
              beneficiary_user_id: candidateRow.beneficiary_user_id,
              category: candidateRow.category,
              situation_summary: candidateRow.situation_summary,
            };
            continue;
          }
          if (kind === 'fk_beneficiary') {
            candidateRow = { ...candidateRow, beneficiary_user_id: null };
            continue;
          }
          if (kind === 'invalid_category_enum') {
            const currentSummary = String(candidateRow.situation_summary || '');
            const prefixedSummary = currentSummary.startsWith('[')
              ? currentSummary
              : `[${payload.category}] ${currentSummary}`;
            candidateRow = {
              ...candidateRow,
              category: 'food_relief',
              situation_summary: prefixedSummary,
            };
            continue;
          }
          if (kind === 'rls_denied') {
            if (!triedTokenWriter && reqToken) {
              const tokenClient = createServerSupabaseForToken(reqToken);
              if (tokenClient) {
                activeWriter = tokenClient;
                triedTokenWriter = true;
                continue;
              }
            }
            if (candidateRow.beneficiary_user_id !== null) {
              candidateRow = { ...candidateRow, beneficiary_user_id: null };
              continue;
            }
          }

          console.error(
            'Supabase assistance request persistence fallback to local store:',
            error.code,
            error.message
          );
          break;
        }
      } catch (err) {
        console.error('Supabase assistance request network fallback to local store:', err);
      }
    }

    const created = createAssistanceRequestRecord({
      id: recordId,
      referenceTicket: ticket,
      beneficiaryUserId: session?.userId || null,
      applicantFullName: payload.applicantFullName || null,
      category: payload.category,
      wilaya: formattedLocation,
      requestedAmountDzd: payload.requestedAmountDzd,
      householdSize: payload.householdSize,
      situationSummary: payload.situationSummary,
      privateContactEmail: payload.privateContactEmail,
      privateContactPhone: payload.privateContactPhone,
      payoutMethod: payload.payoutMethod || null,
      payoutAccountHolder: payload.payoutAccountHolder || null,
      payoutAccountNumber: payload.payoutAccountNumber || null,
      payoutBankName: payload.payoutBankName || null,
      documentFilename: payload.documentFilename,
    });

    if (session?.userId) {
      addNotification({
        userId: session.userId,
        title: `Request ${ticket} Received`,
        body: `Your confidential assistance request for ${formattedLocation} has been queued for verification.`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: session?.email || 'confidential-intake',
      action: 'ASSISTANCE_REQUEST_SUBMITTED',
      entityType: 'assistance_request',
      summary: `Confidential assistance request ${ticket} queued from ${formattedLocation}.`,
    });

    res.status(201).json({
      referenceTicket: created.referenceTicket,
      status: created.status,
      maskedPayoutAccount: created.maskedPayoutAccount || null,
      createdAt: created.createdAt,
      savedToSupabase,
    });
  });

  // 5. Registration (allows donor, beneficiary, or organizer; strictly blocks admin/owner self-signup)
  app.post('/api/auth/register', async (req, res) => {
    try {
      const body = req.body || {};
      const requestedRole = body.role;
      const safeRole: UserRole =
        requestedRole === 'beneficiary' || requestedRole === 'organizer' || requestedRole === 'donor'
          ? requestedRole
          : 'donor';

      const input = {
        fullName: String(body.fullName || '').trim(),
        email: String(body.email || '').trim().toLowerCase(),
        password: String(body.password || ''),
        role: safeRole,
        wilaya: String(body.wilaya || ''),
        country: String(body.country || 'Algeria'),
        preferredLocale: (['en', 'fr', 'ar'].includes(body.preferredLocale)
          ? body.preferredLocale
          : 'ar') as Locale,
        acceptedPrivacy: Boolean(body.acceptedPrivacy),
      };

      if (input.email === getPlatformOwnerEmail()) {
        res.status(403).json({
          error: 'The Platform Owner email is reserved and cannot be claimed via public registration.',
        });
        return;
      }

      const errors = validateRegistrationForm(input);
      if (Object.keys(errors).length > 0) {
        res.status(400).json({ error: 'Validation failed', errors });
        return;
      }

      const supabaseAdmin = createServerSupabaseAdmin();
      const supabaseAnon = createServerSupabaseAnon();

      const requestOrigin = resolvePublicRequestOrigin(req);
      const emailRedirectTo = requestOrigin ? `${requestOrigin}/login` : undefined;

      if (supabaseAdmin) {
        let createResult: Awaited<ReturnType<typeof supabaseAdmin.auth.admin.createUser>>;
        try {
          createResult = await supabaseAdmin.auth.admin.createUser({
            email: input.email,
            password: input.password,
            email_confirm: true,
            user_metadata: {
              full_name: input.fullName,
              role: input.role,
              wilaya: input.wilaya,
              country: input.country,
              preferred_locale: input.preferredLocale,
            },
          });
        } catch (err) {
          console.error('Supabase admin.createUser network failure:', err);
          res.status(503).json({
            error:
              'Unable to reach the Supabase authentication service. Please check your connection and try again.',
          });
          return;
        }

        const { data, error } = createResult;
        if (error || !data.user) {
          const msg = error?.message || 'Registration failed';
          if (/already registered|already exists|duplicate/i.test(msg)) {
            res.status(409).json({ error: 'An account with this email already exists.' });
            return;
          }
          res.status(400).json({ error: msg });
          return;
        }

        const organizerApproved = input.role !== 'organizer';
        const accountStatus: AccountStatus =
          input.role === 'organizer' ? 'pending_approval' : 'active';

        await supabaseAdmin.from('profiles').upsert({
          id: data.user.id,
          role: input.role,
          full_name: input.fullName,
          wilaya: input.wilaya,
          country: input.country,
          preferred_locale: input.preferredLocale,
          organizer_approved: organizerApproved,
          account_status: accountStatus,
        });

        const signInClient = supabaseAnon || createServerSupabaseAdmin();
        const { data: signInData, error: signInError } = signInClient
          ? await signInClient.auth.signInWithPassword({
              email: input.email,
              password: input.password,
            })
          : { data: { session: null, user: null }, error: null };

        if (signInError || !signInData.session) {
          res.status(202).json({
            requiresEmailConfirmation: true,
            message:
              'Account created successfully. Please sign in or confirm your email address if prompted.',
            user: null,
          });
          return;
        }

        const profile: UserProfile = {
          id: data.user.id,
          email: input.email,
          role: input.role,
          fullName: input.fullName,
          wilaya: input.wilaya,
          country: input.country,
          preferredLocale: input.preferredLocale,
          organizerApproved,
          accountStatus,
          createdAt: data.user.created_at || new Date().toISOString(),
        };

        setSessionCookie(req, res, signInData.session.access_token);
        res.status(201).json({
          token: signInData.session.access_token,
          refreshToken: signInData.session.refresh_token,
          user: profile,
        });
        return;
      }

      if (supabaseAnon) {
        let signUpResult: Awaited<ReturnType<typeof supabaseAnon.auth.signUp>>;
        try {
          signUpResult = await supabaseAnon.auth.signUp({
            email: input.email,
            password: input.password,
            options: {
              emailRedirectTo,
              data: {
                full_name: input.fullName,
                role: input.role,
                wilaya: input.wilaya,
                country: input.country,
                preferred_locale: input.preferredLocale,
              },
            },
          });
        } catch (err) {
          console.error('Supabase auth.signUp network failure:', err);
          res.status(503).json({
            error:
              'Unable to reach the Supabase authentication service. Please check your connection and try again.',
          });
          return;
        }

        const { data: signUpData, error: signUpError } = signUpResult;
        if (signUpError) {
          const msg = signUpError.message || 'Registration failed.';
          if (/already registered|already exists/i.test(msg)) {
            res.status(409).json({ error: 'An account with this email already exists.' });
            return;
          }
          const status = Number((signUpError as { status?: number }).status || 400);
          res.status(status >= 500 ? 503 : 400).json({ error: msg });
          return;
        }

        if (!signUpData.user) {
          res.status(400).json({ error: 'Registration failed. Please try again.' });
          return;
        }

        // Supabase returns user with empty identities array when email already exists and confirmation is ON
        if (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
          res.status(409).json({ error: 'An account with this email already exists.' });
          return;
        }

        if (!signUpData.session) {
          res.status(202).json({
            requiresEmailConfirmation: true,
            message:
              'Account created. Please check your email inbox and click the confirmation link before signing in.',
            user: null,
          });
          return;
        }

        const organizerApproved = input.role !== 'organizer';
        const accountStatus: AccountStatus =
          input.role === 'organizer' ? 'pending_approval' : 'active';

        const userScopedClient = createServerSupabaseForToken(signUpData.session.access_token);
        if (userScopedClient) {
          try {
            await userScopedClient.from('profiles').upsert(
              {
                id: signUpData.user.id,
                role: input.role,
                full_name: input.fullName,
                wilaya: input.wilaya,
                country: input.country,
                preferred_locale: input.preferredLocale,
                organizer_approved: organizerApproved,
                account_status: accountStatus,
              },
              { onConflict: 'id', ignoreDuplicates: true }
            );
          } catch {
            // DB trigger 008 handles profile creation if upsert is skipped
          }
        }

        const profile: UserProfile = {
          id: signUpData.user.id,
          email: input.email,
          role: input.role,
          fullName: input.fullName,
          wilaya: input.wilaya,
          country: input.country,
          preferredLocale: input.preferredLocale,
          organizerApproved,
          accountStatus,
          createdAt: signUpData.user.created_at || new Date().toISOString(),
        };

        setSessionCookie(req, res, signUpData.session.access_token);
        res.status(201).json({
          token: signUpData.session.access_token,
          refreshToken: signUpData.session.refresh_token,
          user: profile,
        });
        return;
      }

      if (findUserByEmail(input.email)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const profile = createUser({
        id: crypto.randomUUID(),
        email: input.email,
        passwordHash: hashPassword(input.password),
        role: input.role,
        fullName: input.fullName,
        wilaya: input.wilaya,
        country: input.country,
        preferredLocale: input.preferredLocale,
      });

      addNotification({
        userId: profile.id,
        title: 'Welcome to Sadaqati · صدقتي',
        body:
          profile.role === 'organizer'
            ? 'Your organizer account is registered and awaiting administrator verification approval.'
            : 'Your account is active and protected with confidential stewardship.',
        kind: 'system',
      });

      addAuditLog({
        actorEmail: profile.email,
        action: 'USER_REGISTERED',
        entityType: 'user',
        summary: `Registered ${profile.role} account from ${profile.wilaya || profile.country}.`,
      });

      const token = signSessionToken(profile);
      setSessionCookie(req, res, token);
      res.status(201).json({
        token,
        user: profile,
      });
    } catch (err) {
      console.error('Unexpected registration error:', err);
      res.status(500).json({ error: 'Unable to complete registration right now. Please try again.' });
    }
  });

  // 6. Login
  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      const errors = validateLoginForm(email, password);
      if (Object.keys(errors).length > 0) {
        res.status(400).json({ error: 'Validation failed', errors });
        return;
      }

      const supabaseAnon = createServerSupabaseAnon();
      const supabaseAdmin = createServerSupabaseAdmin();
      const supabaseAuthClient = supabaseAnon || supabaseAdmin;
      if (supabaseAuthClient) {
        let signInResult: Awaited<ReturnType<typeof supabaseAuthClient.auth.signInWithPassword>>;
        try {
          signInResult = await supabaseAuthClient.auth.signInWithPassword({ email, password });
        } catch (err) {
          console.error('Supabase login connection failure:', err);
          res.status(503).json({
            error:
              'Unable to reach the Supabase authentication service. Please check your internet connection and Supabase configuration.',
          });
          return;
        }

        const { data, error } = signInResult;
        if (error) {
          const msg = error.message || '';
          const status = Number((error as { status?: number }).status || 0);
          if (status >= 500 || /fetch|network|timeout|enotfound|econnrefused|econnreset/i.test(msg)) {
            res.status(503).json({
              error:
                'Supabase authentication service is temporarily unavailable or unreachable. Please verify your Supabase URL and try again.',
            });
            return;
          }
          if (/email not confirmed/i.test(msg)) {
            res.status(403).json({
              error: 'Please confirm your email address before signing in.',
            });
            return;
          }
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }

        if (!data.user || !data.session) {
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }

        const profileReader = supabaseAdmin || createServerSupabaseForToken(data.session.access_token);
        let profileRow: Record<string, unknown> | null = null;
        let adminRoleRow: Record<string, unknown> | null = null;
        if (profileReader) {
          const [profRes, adminRow] = await Promise.all([
            profileReader
              .from('profiles')
              .select('role, full_name, wilaya, country, preferred_locale, organizer_approved, account_status, created_at')
              .eq('id', data.user.id)
              .maybeSingle(),
            findSupabaseAdminRoleRow(profileReader, data.user.id, email),
          ]);
          profileRow = profRes.data;
          adminRoleRow = adminRow;
        }

        const resolved = buildSupabaseUserProfile({
          supaUser: data.user,
          profileRow,
          adminRoleRow,
          ownerEmail: getPlatformOwnerEmail(),
        });

        if (!resolved.profile) {
          res.status(403).json({ error: resolved.blockedError || 'Account access denied.' });
          return;
        }

        const profile = resolved.profile;
        const resolvedRole = profile.role;

        if ((supabaseAdmin || profileReader) && !profileRow) {
          const writer = supabaseAdmin || profileReader!;
          try {
            await writer.from('profiles').upsert(
              {
                id: data.user.id,
                role:
                  resolvedRole === 'super_admin' ||
                  resolvedRole === 'admin' ||
                  resolvedRole === 'moderator'
                    ? supabaseAdmin
                      ? resolvedRole
                      : 'donor'
                    : profile.role === 'beneficiary' || profile.role === 'organizer'
                      ? profile.role
                      : 'donor',
                full_name: profile.fullName,
                wilaya: profile.wilaya,
                country: profile.country,
                preferred_locale: profile.preferredLocale,
                organizer_approved: profile.organizerApproved,
              },
              { onConflict: 'id', ignoreDuplicates: true }
            );
          } catch {
            // Non-blocking fallback
          }
        }

        setSessionCookie(req, res, data.session.access_token);
        res.json({
          token: data.session.access_token,
          refreshToken: data.session.refresh_token,
          user: profile,
        });
        return;
      }

      const stored = findUserByEmail(email);
      if (!stored || !verifyPassword(password, stored.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (stored.profile.accountStatus === 'suspended') {
        res.status(403).json({ error: 'This account has been suspended by an administrator.' });
        return;
      }
      if (isStaffRole(stored.profile.role)) {
        const adminRow = findAdminRoleByEmailOrUserId(stored.profile.email, stored.profile.id);
        if (adminRow && !adminRow.isActive) {
          res.status(403).json({ error: 'This administrator account has been deactivated by the Super Admin.' });
          return;
        }
        touchAdminActivity(stored.profile.email);
      }

      const token = signSessionToken(stored.profile);
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: stored.profile,
      });
    } catch (err) {
      console.error('Unexpected login error:', err);
      res.status(500).json({ error: 'Unable to complete sign-in right now. Please try again.' });
    }
  });

  // 6a. Forgot Password (dispatches real Supabase recovery email; never simulates recovery)
  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const clientIp =
        String(req.headers['x-forwarded-for'] || req.ip || 'unknown')
          .split(',')[0]
          .trim() || 'unknown';
      if (isPasswordResetRateLimited(clientIp)) {
        res.status(429).json({
          error: 'Too many password reset requests. Please wait a few minutes and try again.',
        });
        return;
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const supabaseImplicit = createServerSupabaseImplicitAnon();
      if (!supabaseImplicit) {
        res.status(503).json({
          error:
            'Password recovery email service is not configured yet (Supabase credentials missing).',
        });
        return;
      }

      const requestOrigin = resolvePublicRequestOrigin(req);
      const redirectTo = requestOrigin ? `${requestOrigin}/reset-password` : undefined;

      const { error } = await supabaseImplicit.auth.resetPasswordForEmail(email, {
        redirectTo,
      });

      if (error) {
        const msg = error.message || '';
        const status = Number((error as { status?: number }).status || 400);
        if (status === 429 || /rate limit|too many/i.test(msg)) {
          res.status(429).json({
            error: 'Too many password reset attempts. Please wait a minute and try again.',
          });
          return;
        }
        if (status >= 500 || /fetch|network|timeout|enotfound|econnrefused/i.test(msg)) {
          res.status(503).json({
            error: 'Unable to reach Supabase authentication service. Please try again later.',
          });
          return;
        }
        res.status(400).json({ error: msg || 'Unable to send password recovery email.' });
        return;
      }

      res.json({
        ok: true,
        message:
          'If an account is registered with this email address, a password recovery link has been sent. Please check your inbox and spam folder.',
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      res.status(503).json({
        error: 'Unable to send password recovery email right now. Please try again later.',
      });
    }
  });

  // 6b. First-Run Platform Owner Claim & Setup (Local Preview / Non-Supabase mode only, locked once claimed)
  app.get('/api/auth/owner-setup-status', (_req, res) => {
    const supabaseConfigured = isServerSupabaseConfigured() || isServerSupabaseAnonConfigured();
    const claimed = isOwnerPasswordClaimed();
    res.json({
      supabaseConfigured,
      ownerClaimed: claimed,
      requiresSetupPasscode: Boolean(process.env.PLATFORM_OWNER_PASSCODE),
      ownerEmailHint: !supabaseConfigured && !claimed ? getPlatformOwnerEmail() : undefined,
    });
  });

  app.post('/api/auth/owner-setup', (req, res) => {
    if (isServerSupabaseConfigured() || isServerSupabaseAnonConfigured()) {
      res.status(403).json({ error: 'Owner password setup is handled by Supabase Auth in production mode.' });
      return;
    }
    if (isOwnerPasswordClaimed()) {
      res.status(409).json({ error: 'Platform Owner credentials have already been claimed.' });
      return;
    }

    const email = normalizeEmail(String(req.body?.email || ''));
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || '').trim();
    const setupPasscode = String(req.body?.setupPasscode || '');

    if (email !== getPlatformOwnerEmail()) {
      res.status(403).json({ error: 'Only the designated Platform Owner email may claim Super Admin ownership.' });
      return;
    }
    if (process.env.PLATFORM_OWNER_PASSCODE && setupPasscode !== process.env.PLATFORM_OWNER_PASSCODE) {
      res.status(403).json({ error: 'Invalid owner setup passcode.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Owner password must be at least 8 characters.' });
      return;
    }

    const ownerProfile = claimPlatformOwnerPassword(hashPassword(password), fullName);
    touchAdminActivity(ownerProfile.email);
    addAuditLog({
      actorEmail: ownerProfile.email,
      action: 'PLATFORM_OWNER_INITIALIZED',
      entityType: 'admin_role',
      summary: 'Platform Owner (Super Administrator) initialized server credentials.',
    });

    const token = signSessionToken(ownerProfile);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: ownerProfile,
    });
  });

  // 7. Preview Session Switcher (strictly disabled when Supabase production mode is active)
  app.post('/api/auth/preview-session', (req, res) => {
    if (isServerSupabaseConfigured() || isServerSupabaseAnonConfigured()) {
      res.status(403).json({ error: 'Preview sessions are disabled in production Supabase mode.' });
      return;
    }

    const roleInput = req.body?.role;
    const role: UserRole =
      roleInput === 'super_admin' ||
      roleInput === 'admin' ||
      roleInput === 'moderator' ||
      roleInput === 'beneficiary' ||
      roleInput === 'organizer' ||
      roleInput === 'donor'
        ? roleInput
        : 'donor';

    if (role === 'super_admin') {
      const ownerEmail = getPlatformOwnerEmail();
      const ownerRecord = findUserByEmail(ownerEmail);
      if (!ownerRecord) {
        res.status(500).json({ error: 'Platform owner profile not bootstrapped.' });
        return;
      }
      touchAdminActivity(ownerEmail);
      const token = signSessionToken(ownerRecord.profile);
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: ownerRecord.profile,
      });
      return;
    }

    const names: Record<Exclude<UserRole, 'super_admin'>, string> = {
      donor: 'Karim Mansouri (Donor Preview)',
      beneficiary: 'Household Representative (Beneficiary Preview)',
      organizer: 'Association Al-Amal (Verified Organizer Preview)',
      moderator: 'Document Reviewer (Moderator Preview)',
      admin: 'Delegated Operations Admin (Admin Preview)',
    };

    const previewId = `preview-${role}-001`;
    const previewEmail = `${role}-preview@sadaqati.dz`;
    let profile = findUserById(previewId);

    if (!profile) {
      profile = createUser({
        id: previewId,
        email: previewEmail,
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        role,
        fullName: names[role],
        wilaya: 'Algiers',
        country: 'Algeria',
        preferredLocale: 'ar',
      });
      if (role === 'organizer' || role === 'admin' || role === 'moderator') {
        profile = adminUpdateUser(previewId, { organizerApproved: true, accountStatus: 'active' })!;
      }
    }

    if (isStaffRole(role)) {
      ensurePreviewAdminRole(profile);
      profile = findUserById(previewId) || profile;
      const adminRow = findAdminRoleByEmailOrUserId(profile.email, profile.id);
      if (adminRow && !adminRow.isActive) {
        res.status(403).json({ error: 'Preview administrator account is currently deactivated.' });
        return;
      }
      touchAdminActivity(profile.email);
    }

    const token = signSessionToken(profile);
    setSessionCookie(req, res, token);
    res.json({
      token,
      user: profile,
    });
  });

  // 7b. Administrator Invitation Validation & Authenticated Acceptance
  app.get('/api/auth/admin-invite/validate', async (req, res) => {
    const rawToken = normalizeInviteToken(req.query.token);
    if (!rawToken) {
      res.status(400).json({ error: 'Invitation token is required.' });
      return;
    }

    const invite = await resolveAdminInvitationEverywhere(rawToken);
    if (!invite) {
      res.status(404).json({ error: 'Invitation not found or invalid.' });
      return;
    }

    let hasExistingAccount = Boolean(findUserByEmail(invite.email));
    if (!hasExistingAccount) {
      const supabaseAdmin = createServerSupabaseAdmin();
      if (supabaseAdmin) {
        const existingSupaUser = await findSupabaseAuthUserByEmail(supabaseAdmin, invite.email);
        if (existingSupaUser) {
          hasExistingAccount = true;
        }
      }
    }

    res.json({
      invitation: {
        id: invite.id,
        email: invite.email,
        fullName: invite.fullName,
        assignedRole: invite.assignedRole,
        permissions: invite.permissions,
        status: invite.status,
        invitedByEmail: invite.invitedByEmail,
        expiresAt: invite.expiresAt,
      },
      hasExistingAccount,
    });
  });

  app.post('/api/auth/admin-invite/accept', async (req: AuthenticatedRequest, res) => {
    try {
      const rawToken = normalizeInviteToken(req.body?.token);
      const password = String(req.body?.password || '');
      const fullName = String(req.body?.fullName || '').trim();

      if (!rawToken) {
        res.status(400).json({ error: 'Invitation token is required.' });
        return;
      }

      const invite = await resolveAdminInvitationEverywhere(rawToken);
      if (!invite) {
        res.status(404).json({ error: 'Invitation not found or invalid.' });
        return;
      }
      if (invite.status !== 'pending') {
        res.status(409).json({ error: `This invitation is ${invite.status} and cannot be used.` });
        return;
      }

      const safeName = fullName.length >= 2 ? fullName : invite.fullName;
      const activeSession = await resolveSession(req);
      const supabaseAdmin = createServerSupabaseAdmin();
      const supabaseAuthClient = createServerSupabaseAnon() || supabaseAdmin;
      let targetUser: UserProfile | null = null;
      let supabaseAccessToken: string | null = null;
      let supabaseRefreshToken: string | null = null;

      if (activeSession) {
        if (normalizeEmail(activeSession.email) !== normalizeEmail(invite.email)) {
          res.status(403).json({
            error: 'You are signed in with a different email address than the invitation.',
          });
          return;
        }

        targetUser =
          findUserById(activeSession.userId) ||
          upsertMirroredUser({
            id: activeSession.userId,
            email: invite.email,
            role: invite.assignedRole,
            fullName: safeName || activeSession.fullName,
            wilaya: activeSession.wilaya,
            country: activeSession.country,
            preferredLocale: activeSession.preferredLocale,
            organizerApproved: true,
            accountStatus: 'active',
          });
      } else if (supabaseAdmin && supabaseAuthClient) {
        if (!password) {
          res.status(400).json({ error: 'Password is required to accept this invitation.' });
          return;
        }

        let supaUserId: string | null = null;

        // First attempt sign-in in case the invited email already has a Supabase Auth account
        const signInAttempt = await supabaseAuthClient.auth.signInWithPassword({
          email: normalizeEmail(invite.email),
          password,
        });

        if (!signInAttempt.error && signInAttempt.data.user && signInAttempt.data.session) {
          supaUserId = signInAttempt.data.user.id;
          supabaseAccessToken = signInAttempt.data.session.access_token;
          supabaseRefreshToken = signInAttempt.data.session.refresh_token;
        } else {
          const existingAuthUser = await findSupabaseAuthUserByEmail(supabaseAdmin, invite.email);
          if (existingAuthUser) {
            res.status(401).json({
              error: 'Please enter your valid account password to authenticate and accept this invitation.',
            });
            return;
          }

          if (password.length < 8) {
            res.status(400).json({
              error: 'Choose a password of at least 8 characters to activate your account.',
            });
            return;
          }

          const { data: createdData, error: createErr } = await supabaseAdmin.auth.admin.createUser({
            email: normalizeEmail(invite.email),
            password,
            email_confirm: true,
            user_metadata: {
              full_name: safeName,
              role: invite.assignedRole,
              wilaya: 'Algiers',
              country: 'Algeria',
              preferred_locale: 'ar',
            },
          });

          if (createErr || !createdData.user) {
            if (isSupabaseDuplicateUserError(createErr)) {
              res.status(401).json({
                error: 'Please enter your valid account password to authenticate and accept this invitation.',
              });
              return;
            }
            res.status(500).json({
              error: createErr?.message || 'Unable to activate invited administrator account.',
            });
            return;
          }

          supaUserId = createdData.user.id;

          const postCreateSignIn = await supabaseAuthClient.auth.signInWithPassword({
            email: normalizeEmail(invite.email),
            password,
          });
          if (!postCreateSignIn.error && postCreateSignIn.data.session) {
            supabaseAccessToken = postCreateSignIn.data.session.access_token;
            supabaseRefreshToken = postCreateSignIn.data.session.refresh_token;
          }
        }

        targetUser = upsertMirroredUser({
          id: supaUserId,
          email: invite.email,
          role: invite.assignedRole,
          fullName: safeName,
          wilaya: 'Algiers',
          country: 'Algeria',
          preferredLocale: 'ar',
          organizerApproved: true,
          accountStatus: 'active',
        });
      } else {
        const existing = findUserByEmail(invite.email);
        if (existing) {
          if (!password || !verifyPassword(password, existing.passwordHash)) {
            res.status(401).json({
              error: 'Please enter your valid account password to authenticate and accept this invitation.',
            });
            return;
          }
          targetUser = existing.profile;
        } else {
          if (password.length < 8) {
            res.status(400).json({
              error: 'Choose a password of at least 8 characters to activate your account.',
            });
            return;
          }
          targetUser = createUser({
            id: crypto.randomUUID(),
            email: invite.email,
            passwordHash: hashPassword(password),
            role: invite.assignedRole,
            fullName: safeName,
            wilaya: 'Algiers',
            country: 'Algeria',
            preferredLocale: 'ar',
          });
        }
      }

      if (!targetUser) {
        res.status(500).json({ error: 'Unable to authenticate invited administrator account.' });
        return;
      }

      const finalFullName = fullName.length >= 2 ? fullName : targetUser.fullName || invite.fullName;
      const nowIso = new Date().toISOString();

      // Persist administrator activation to Supabase Auth app_metadata + profiles + RBAC tables
      if (supabaseAdmin && isUuidString(targetUser.id)) {
        try {
          await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
            app_metadata: {
              admin_role: invite.assignedRole,
              admin_permissions: invite.permissions,
              admin_active: true,
              invited_by: invite.invitedByEmail,
            },
            user_metadata: {
              full_name: finalFullName,
            },
          });

          const profilePayload = {
            id: targetUser.id,
            role: invite.assignedRole,
            full_name: finalFullName,
            wilaya: targetUser.wilaya || 'Algiers',
            country: targetUser.country || 'Algeria',
            preferred_locale: targetUser.preferredLocale || 'ar',
            organizer_approved: true,
            account_status: 'active',
          };
          const { error: profErr } = await supabaseAdmin
            .from('profiles')
            .upsert(profilePayload, { onConflict: 'id' });
          if (profErr && invite.assignedRole === 'moderator') {
            // Legacy DBs prior to migration 006 may not yet include 'moderator' in user_role enum
            await supabaseAdmin
              .from('profiles')
              .upsert({ ...profilePayload, role: 'admin' }, { onConflict: 'id' });
          }

          const existingSupabaseRole = await findSupabaseAdminRoleRow(
            supabaseAdmin,
            targetUser.id,
            invite.email
          );

          if (existingSupabaseRole?.id) {
            await supabaseAdmin
              .from('admin_roles')
              .update({
                user_id: targetUser.id,
                full_name: finalFullName,
                admin_role: invite.assignedRole,
                permissions: invite.permissions,
                is_active: true,
                invited_by: invite.invitedByEmail,
                last_activity_at: nowIso,
              })
              .eq('id', String(existingSupabaseRole.id));
          } else {
            await supabaseAdmin.from('admin_roles').insert({
              user_id: targetUser.id,
              email: normalizeEmail(invite.email),
              full_name: finalFullName,
              admin_role: invite.assignedRole,
              permissions: invite.permissions,
              is_active: true,
              is_platform_owner: false,
              invited_by: invite.invitedByEmail,
              added_at: nowIso,
              last_activity_at: nowIso,
            });
          }

          await supabaseAdmin
            .from('admin_invitations')
            .update({ status: 'accepted', accepted_at: nowIso })
            .eq('id', invite.id);
        } catch (err) {
          console.warn('Supabase optional RBAC table sync notice:', err);
        }
      }

      const activatedRole = acceptAdminInvitationForUser({
        invitationId: invite.id,
        userId: targetUser.id,
        email: invite.email,
        fullName: finalFullName,
      });

      if (!activatedRole) {
        res.status(409).json({ error: 'Unable to accept administrator invitation.' });
        return;
      }

      const updatedUser = findUserById(targetUser.id)!;
      addAuditLog({
        actorEmail: updatedUser.email,
        action: 'ADMIN_INVITE_ACCEPTED',
        entityType: 'admin_role',
        summary: `${updatedUser.email} accepted invitation and activated ${activatedRole.adminRole} access.`,
      });

      const finalToken =
        supabaseAccessToken ||
        (activeSession && extractRequestToken(req)?.token) ||
        signSessionToken(updatedUser);

      setSessionCookie(req, res, finalToken);
      res.json({
        token: finalToken,
        refreshToken: supabaseRefreshToken || undefined,
        user: updatedUser,
        adminRole: activatedRole,
      });
    } catch (err) {
      console.error('Unexpected admin invitation acceptance error:', err);
      res.status(500).json({ error: 'Unable to accept administrator invitation right now.' });
    }
  });

  // 8. Current session check, logout, & profile update
  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', async (req, res) => {
    const extracted = extractRequestToken(req);
    const session = await resolveSession(req);
    if (!session || !extracted) {
      res.status(200).json({ authenticated: false, token: null, user: null });
      return;
    }
    const dbUser = findUserById(session.userId);
    res.json({
      authenticated: true,
      token: extracted.token,
      user: dbUser || {
        id: session.userId,
        email: session.email,
        role: session.role,
        adminPermissions: session.adminPermissions,
        isPlatformOwner: session.isPlatformOwner,
        fullName: session.fullName,
        wilaya: session.wilaya,
        country: session.country,
        preferredLocale: session.preferredLocale,
        organizerApproved: session.organizerApproved,
        accountStatus: 'active',
        createdAt: new Date().toISOString(),
      },
    });
  });

  app.patch('/api/profile', requireAuth(), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const fullName = String(req.body?.fullName || '').trim();
    const wilaya = req.body?.wilaya ? String(req.body.wilaya).trim() : null;
    const country = String(req.body?.country || 'Algeria').trim();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;
    const bio = req.body?.bio ? String(req.body.bio).trim() : null;
    const preferredLocale = (['en', 'fr', 'ar'].includes(req.body?.preferredLocale)
      ? req.body.preferredLocale
      : user.preferredLocale) as Locale;

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    const updated = updateUserProfile(user.userId, {
      fullName,
      wilaya,
      country,
      phone,
      bio,
      preferredLocale,
    });

    if (!updated) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }

    res.json({ user: updated });
  });

  // 8b. Authenticated Password Change (verifies current password; never logs plaintext secrets)
  app.post('/api/auth/change-password', requireAuth(), async (req: AuthenticatedRequest, res) => {
    try {
      const sessionUser = req.sessionUser!;
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');

      const strength = getPasswordStrength(newPassword);
      if (!strength.hasMinLength) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      if (!strength.hasLetter || !strength.hasNumber) {
        res.status(400).json({ error: 'New password must include at least one letter and one number.' });
        return;
      }

      if (sessionUser.userId.startsWith('preview-')) {
        res.status(403).json({
          error:
            'Preview sessions use temporary accounts. Sign in with your real administrator account to change its password.',
        });
        return;
      }

      const supabaseAdmin = createServerSupabaseAdmin();
      const supabaseAnon = createServerSupabaseAnon();
      if (supabaseAdmin || supabaseAnon) {
        if (!currentPassword) {
          res.status(400).json({ error: 'Current password is required.' });
          return;
        }
        const verifier = supabaseAnon || supabaseAdmin!;
        const { data: verifyData, error: verifyErr } = await verifier.auth.signInWithPassword({
          email: normalizeEmail(sessionUser.email),
          password: currentPassword,
        });
        if (verifyErr || !verifyData.user) {
          res.status(403).json({ error: 'Current password is incorrect.' });
          return;
        }

        if (supabaseAdmin) {
          const { error: adminUpdateErr } = await supabaseAdmin.auth.admin.updateUserById(
            verifyData.user.id,
            { password: newPassword }
          );
          if (adminUpdateErr) {
            res.status(400).json({ error: adminUpdateErr.message || 'Unable to update password.' });
            return;
          }
        } else if (verifyData.session) {
          const userClient = createServerSupabaseForToken(verifyData.session.access_token);
          if (!userClient) {
            res.status(503).json({ error: 'Supabase authentication client is unavailable.' });
            return;
          }
          const { error: userUpdateErr } = await userClient.auth.updateUser({ password: newPassword });
          if (userUpdateErr) {
            res.status(400).json({ error: userUpdateErr.message || 'Unable to update password.' });
            return;
          }
        }

        addAuditLog({
          actorEmail: sessionUser.email,
          action: 'PASSWORD_CHANGED',
          entityType: 'user',
          summary: `Password updated for authenticated ${sessionUser.role} account.`,
        });
        res.json({ ok: true });
        return;
      }

      const stored = findStoredUserById(sessionUser.userId) || findUserByEmail(sessionUser.email);
      if (!stored) {
        res.status(404).json({ error: 'Account record not found.' });
        return;
      }

      if (stored.passwordHash.includes(':')) {
        if (!currentPassword || !verifyPassword(currentPassword, stored.passwordHash)) {
          res.status(403).json({ error: 'Current password is incorrect.' });
          return;
        }
      }

      const updated = updateUserPasswordHash(stored.profile.id, hashPassword(newPassword));
      if (!updated) {
        res.status(500).json({ error: 'Unable to persist updated password.' });
        return;
      }

      addAuditLog({
        actorEmail: stored.profile.email,
        action: 'PASSWORD_CHANGED',
        entityType: 'user',
        summary: `Password updated for authenticated ${stored.profile.role} account.`,
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'Unable to update password right now. Please try again.' });
    }
  });

  // 9. Donations & Algeria Payment Architecture (Supports Demo Payment Mode + Supabase Persistence)
  app.post(
    '/api/pledges',
    requireAuth(['donor', 'organizer', 'moderator', 'admin', 'super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const user = req.sessionUser!;
      const body = (req.body || {}) as Record<string, unknown>;

      // Security requirement: never request, accept, or store real bank card details
      const forbiddenCardKeys = [
        'cardNumber',
        'card_number',
        'pan',
        'cvv',
        'cvc',
        'pin',
        'expiry',
        'cardExpiry',
        'card_expiry',
      ];
      const hasSensitiveCardInput = forbiddenCardKeys.some(
        (key) => body[key] !== undefined && String(body[key]).trim() !== ''
      );
      if (hasSensitiveCardInput) {
        res.status(400).json({
          error: 'Real bank card details are never requested or stored on this platform.',
        });
        return;
      }

      const caseId = String(body.caseId || '');
      const amountDzd = Number(body.amountDzd);
      const pledgeKind = body.pledgeKind === 'sadaqah' ? 'sadaqah' : 'zakat';
      const isAnonymous = Boolean(body.isAnonymous);
      const paymentMethodInput = String(body.paymentMethod || 'cib') as PaymentMethod;
      const paymentMethod: PaymentMethod = ALLOWED_PAYMENT_METHODS.includes(paymentMethodInput)
        ? paymentMethodInput
        : 'pledge_intent';
      const demoProfileId = body.demoProfileId ? String(body.demoProfileId).trim() : undefined;
      const message = body.message ? String(body.message).trim().slice(0, 280) : null;

      const targetCase = await findCampaignAnywhere(caseId);
      if (!targetCase) {
        res.status(404).json({ error: 'Campaign not found.', code: 'CAMPAIGN_NOT_FOUND' });
        return;
      }
      if (!isCampaignPubliclyActive(targetCase.status)) {
        res.status(400).json({
          error: 'This campaign is currently inactive or unavailable for donations.',
          code: 'CAMPAIGN_INACTIVE',
          status: targetCase.status,
        });
        return;
      }
      if (!Number.isFinite(amountDzd) || amountDzd < 500 || amountDzd > 10000000) {
        res.status(400).json({ error: 'Donation amount must be between 500 and 10,000,000 DZD.' });
        return;
      }

      const paymentIntent = prepareDonationPayment(
        paymentMethod,
        amountDzd,
        targetCase.publicCode,
        demoProfileId
      );
      const donationUuid = crypto.randomUUID();
      const receiptNumber = `RCPT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      let savedToSupabase = false;
      const extractedReqToken = extractRequestToken(req)?.token;
      const supabaseAdmin = createServerSupabaseAdmin();
      const supabaseWriter =
        supabaseAdmin || (extractedReqToken ? createServerSupabaseForToken(extractedReqToken) : null);

      if (supabaseWriter) {
        try {
          // Ensure matching beneficiary case exists in Supabase (keyed by public_code)
          let { data: supaCase } = await supabaseWriter
            .from('beneficiary_cases')
            .select('id, pledged_amount_dzd, donors_count, target_amount_dzd, status')
            .eq('public_code', targetCase.publicCode)
            .maybeSingle();

          if (!supaCase && supabaseAdmin) {
            const { data: insertedCase } = await supabaseAdmin
              .from('beneficiary_cases')
              .upsert(
                {
                  public_code: targetCase.publicCode,
                  organizer_id: isUuidString(targetCase.organizerId) ? targetCase.organizerId : null,
                  organizer_name: targetCase.organizerName || 'Sadaqati Verified Desk',
                  category: targetCase.category,
                  country: targetCase.country || 'Algeria',
                  wilaya: targetCase.wilaya,
                  urgency: targetCase.urgency,
                  donation_type: targetCase.donationType,
                  title_en: targetCase.title.en,
                  title_fr: targetCase.title.fr,
                  title_ar: targetCase.title.ar,
                  summary_en: targetCase.summary.en,
                  summary_fr: targetCase.summary.fr,
                  summary_ar: targetCase.summary.ar,
                  target_amount_dzd: targetCase.targetAmountDzd,
                  pledged_amount_dzd: targetCase.pledgedAmountDzd,
                  donors_count: targetCase.donorsCount,
                  household_dependents: Math.max(1, targetCase.householdDependents),
                  beneficiaries_helped: Math.max(1, targetCase.beneficiariesHelped),
                  status: targetCase.status,
                  is_featured: targetCase.isFeatured,
                  image_url: targetCase.imageUrl || null,
                },
                { onConflict: 'public_code' }
              )
              .select('id, pledged_amount_dzd, donors_count, target_amount_dzd, status')
              .single();
            supaCase = insertedCase;
          }

          if (supaCase?.id) {
            const isUuidDonor =
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                user.userId
              );
            if (isUuidDonor) {
              if (supabaseAdmin) {
                try {
                  await supabaseAdmin.from('profiles').upsert(
                    {
                      id: user.userId,
                      role:
                        user.role === 'beneficiary' || user.role === 'organizer'
                          ? user.role
                          : 'donor',
                      full_name: user.fullName,
                      wilaya: user.wilaya,
                      country: user.country || 'Algeria',
                      preferred_locale: user.preferredLocale || 'ar',
                    },
                    { onConflict: 'id', ignoreDuplicates: true }
                  );
                } catch {
                  // Non-blocking profile ensure
                }
              }

              const { error: pledgeError } = await supabaseWriter.from('donation_pledges').insert({
                id: donationUuid,
                donor_id: user.userId,
                case_id: supaCase.id,
                case_code: targetCase.publicCode,
                amount_dzd: Math.round(amountDzd),
                pledge_kind: pledgeKind,
                status:
                  paymentIntent.paymentStatus === 'pending_gateway'
                    ? 'recorded'
                    : paymentIntent.paymentStatus,
                receipt_number: receiptNumber,
                is_anonymous: isAnonymous,
                donor_display_name: isAnonymous ? 'Anonymous Donor' : user.fullName,
                payment_method: paymentMethod,
                payment_status: paymentIntent.isDemo
                  ? 'demo_simulated'
                  : paymentIntent.paymentStatus,
                gateway_reference: paymentIntent.gatewayReference,
                is_demo: paymentIntent.isDemo,
                payment_mode: paymentIntent.paymentMode,
                demo_test_profile: paymentIntent.fictionalCardSummary?.id || null,
                message,
              });

              if (pledgeError) {
                console.error('Supabase pledge insert error:', pledgeError.message);
              } else {
                savedToSupabase = true;
                if (
                  supabaseAdmin &&
                  (paymentIntent.paymentStatus === 'recorded' ||
                    paymentIntent.paymentStatus === 'verified_settlement')
                ) {
                  const nextTotal =
                    Number(supaCase.pledged_amount_dzd || 0) + Math.round(amountDzd);
                  const nextDonorsCount = Number(supaCase.donors_count || 0) + 1;
                  const nextStatus =
                    nextTotal >= Number(supaCase.target_amount_dzd || 0) &&
                    supaCase.status === 'verified'
                      ? 'funded'
                      : supaCase.status;
                  await supabaseAdmin
                    .from('beneficiary_cases')
                    .update({
                      pledged_amount_dzd: nextTotal,
                      donors_count: nextDonorsCount,
                      status: nextStatus,
                    })
                    .eq('id', supaCase.id);
                }
              }
            }
          }
        } catch (err) {
          console.error('Supabase donation persistence fallback to local ledger:', err);
        }
      }

      const { donation, updatedCase } = createDonation({
        id: donationUuid,
        receiptNumber,
        donorId: user.userId,
        donorDisplayName: user.fullName,
        isAnonymous,
        caseId: targetCase.id,
        caseCode: targetCase.publicCode,
        amountDzd,
        pledgeKind,
        paymentMethod,
        status: paymentIntent.paymentStatus,
        gatewayReference: paymentIntent.gatewayReference,
        isDemo: paymentIntent.isDemo,
        paymentMode: paymentIntent.paymentMode,
        message,
      });

      addNotification({
        userId: user.userId,
        title: `Receipt ${receiptNumber}`,
        body: paymentIntent.providerMessage,
        kind: 'donation',
      });

      if (targetCase.organizerId) {
        addNotification({
          userId: targetCase.organizerId,
          title: `New Contribution to ${targetCase.publicCode}`,
          body: `${isAnonymous ? 'Anonymous Donor' : user.fullName} initiated ${Math.round(amountDzd)} DZD (${paymentMethod}${paymentIntent.isDemo ? ' - Demo' : ''}).`,
          kind: 'donation',
        });
      }

      addAuditLog({
        actorEmail: user.email,
        action: paymentIntent.isDemo
          ? 'DEMO_PAYMENT_RECORDED'
          : paymentIntent.paymentStatus === 'recorded'
            ? 'PLEDGE_RECORDED'
            : 'PAYMENT_INTENT_CREATED',
        entityType: 'donation',
        summary: `${receiptNumber}: ${Math.round(amountDzd)} DZD (${pledgeKind}, ${paymentMethod}, mode=${paymentIntent.paymentMode}) for ${targetCase.publicCode}.`,
      });

      res.status(201).json({
        pledge: donation,
        updatedCase,
        paymentIntent,
        savedToSupabase,
      });
    }
  );

  // 10. Fraud / Suspicious Activity Reporting
  app.post('/api/reports', async (req, res) => {
    const session = await resolveSession(req);
    const campaignId = String(req.body?.campaignId || '');
    const reason = String(req.body?.reason || '').trim();
    const details = String(req.body?.details || '').trim();
    const reporterEmail = session?.email || String(req.body?.reporterEmail || '').trim();

    const campaign = await findCampaignAnywhere(campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.', code: 'CAMPAIGN_NOT_FOUND' });
      return;
    }
    if (!reason || details.length < 10) {
      res.status(400).json({ error: 'Provide a reason and at least 10 characters of details.' });
      return;
    }
    if (!isValidEmail(reporterEmail)) {
      res.status(400).json({ error: 'Provide a valid contact email for follow-up.' });
      return;
    }

    const report = createFraudReport({
      campaignId: campaign.id,
      caseCode: campaign.publicCode,
      reporterEmail,
      reason,
      details,
    });

    addAuditLog({
      actorEmail: reporterEmail,
      action: 'FRAUD_REPORT_SUBMITTED',
      entityType: 'fraud_report',
      summary: `Report filed on ${campaign.publicCode}: ${reason}.`,
    });

    res.status(201).json({ report });
  });

  // 11. Contact & Support
  app.post('/api/support', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim();
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();

    if (name.length < 2 || !isValidEmail(email) || subject.length < 3 || message.length < 10) {
      res.status(400).json({ error: 'Please complete all support fields with valid details.' });
      return;
    }

    const ticket = createSupportMessage({ name, email, subject, message });
    res.status(201).json({ ticket });
  });

  // 11b. Public Visitor Feedback submission (no account required, write-only for visitors)
  app.post('/api/feedback', async (req, res) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (isFeedbackRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many feedback submissions. Please try again later.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawName = body.name !== undefined && body.name !== null ? String(body.name) : '';
    const trimmedName = rawName.trim();
    const rating = Number(body.rating);
    const category = String(body.category || '') as FeedbackCategory;
    const message = String(body.message || '').trim();

    const errors = validateFeedbackInput({
      name: trimmedName || null,
      rating,
      category,
      message,
    });
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors });
      return;
    }

    const safeName = trimmedName ? trimmedName.slice(0, FEEDBACK_NAME_MAX_LENGTH) : null;
    const safeMessage = message.slice(0, FEEDBACK_MESSAGE_MAX_LENGTH);
    const recordId = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    const supabaseAnon = createServerSupabaseAnon();
    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAnon || supabaseAdmin) {
      const supaClient = supabaseAnon || supabaseAdmin!;
      const { error } = await supaClient.from('feedback').insert({
        id: recordId,
        name: safeName,
        rating,
        category,
        message: safeMessage,
        status: 'pending',
        created_at: createdAt,
      });
      if (error) {
        console.error('Supabase feedback insert failed:', error.message);
        res.status(500).json({ error: 'Unable to store feedback securely.' });
        return;
      }

      res.status(201).json({
        feedback: {
          id: recordId,
          rating,
          category,
          status: 'pending' as FeedbackStatus,
          createdAt,
        },
      });
      return;
    }

    const created = createFeedback({
      id: recordId,
      name: safeName,
      rating,
      category,
      message: safeMessage,
    });

    res.status(201).json({
      feedback: {
        id: created.id,
        rating: created.rating,
        category: created.category,
        status: created.status,
        createdAt: created.createdAt,
      },
    });
  });

  // 12. Notifications
  app.get('/api/notifications', requireAuth(), (req: AuthenticatedRequest, res) => {
    res.json({ notifications: listNotificationsForUser(req.sessionUser!.userId) });
  });

  app.post('/api/notifications/:id/read', requireAuth(), (req: AuthenticatedRequest, res) => {
    markNotificationRead(req.params.id, req.sessionUser!.userId);
    res.json({ ok: true });
  });

  // 13. Campaign Creator (Organizer) Routes
  app.post('/api/organizer/campaigns', requireAuth(['organizer', 'admin', 'super_admin']), async (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    if (user.role === 'organizer' && !user.organizerApproved) {
      res.status(403).json({
        error: 'Your organizer account is pending administrator approval before launching campaigns.',
      });
      return;
    }

    const body = req.body || {};
    const title = String(body.title || '').trim();
    const summary = String(body.summary || '').trim();
    const category = body.category as CaseCategory;
    const country = String(body.country || 'Algeria').trim();
    const wilaya = String(body.wilaya || user.wilaya || 'Algiers').trim();
    const urgency = (body.urgency || 'normal') as CampaignUrgency;
    const donationType = (body.donationType || 'both') as DonationTypeFilter;
    const targetAmountDzd = Number(body.targetAmountDzd);
    const beneficiariesHelped = Number(body.beneficiariesHelped || 1);
    const imageUrl =
      body.imageUrl && String(body.imageUrl).startsWith('/api/uploads/public/')
        ? String(body.imageUrl)
        : '/src/assets/images/hero_algeria_solidarity_1795735338721.jpg';
    const documentFilename = body.documentFilename ? String(body.documentFilename) : null;

    const errors = validateCampaignInput({
      title,
      summary,
      category,
      country,
      wilaya,
      urgency,
      donationType,
      targetAmountDzd,
      beneficiariesHelped,
    });
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors });
      return;
    }

    const preliminary = runPreliminaryCampaignChecks({
      title,
      summary,
      targetAmountDzd,
      documentCount: documentFilename ? 1 : 0,
      organizerApproved: user.organizerApproved || isStaffRole(user.role),
    });

    const publicCode = generateAnonymizedCaseCode(category, getNextCampaignSequence());
    const campaign = createCampaign({
      id: `case-${publicCode.toLowerCase()}-${crypto.randomBytes(2).toString('hex')}`,
      publicCode,
      organizerId: user.userId,
      organizerName: user.fullName,
      category,
      country,
      wilaya,
      urgency,
      donationType,
      titleEn: String(body.titleEn || title),
      titleFr: String(body.titleFr || title),
      titleAr: String(body.titleAr || title),
      summaryEn: String(body.summaryEn || summary),
      summaryFr: String(body.summaryFr || summary),
      summaryAr: String(body.summaryAr || summary),
      targetAmountDzd,
      beneficiariesHelped,
      autoCheckScore: preliminary.score,
      imageUrl,
      documentFilename,
      documentLabel: String(body.documentLabel || 'Organizer Supporting Document'),
    });

    await syncCampaignToSupabase(campaign);

    addNotification({
      userId: user.userId,
      title: `Campaign ${publicCode} Submitted`,
      body: `Preliminary trust score: ${preliminary.score}/100. Queued for manual administrator verification.`,
      kind: 'verification',
    });

    addAuditLog({
      actorEmail: user.email,
      action: 'CAMPAIGN_SUBMITTED',
      entityType: 'campaign',
      summary: `Submitted campaign ${publicCode} (${category}, ${wilaya}) with auto-score ${preliminary.score}/100.`,
    });

    res.status(201).json({ campaign, preliminary });
  });

  app.post('/api/organizer/campaigns/:id/updates', requireAuth(['organizer', 'admin', 'super_admin']), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const campaign = getCampaignById(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    if (!hasAdminPermission(user, 'manage_campaigns') && campaign.organizerId !== user.userId) {
      res.status(403).json({ error: 'You may only post updates to your own campaigns.' });
      return;
    }

    const title = String(req.body?.title || '').trim();
    const bodyText = String(req.body?.body || '').trim();
    const amountSpentDzd = Number(req.body?.amountSpentDzd || 0);
    const documentName = req.body?.documentName ? String(req.body.documentName) : null;

    if (title.length < 4 || bodyText.length < 10) {
      res.status(400).json({ error: 'Provide an update title and description (10+ characters).' });
      return;
    }

    const update = createCampaignUpdate({
      campaignId: campaign.id,
      authorId: user.userId,
      title,
      body: bodyText,
      amountSpentDzd: Number.isFinite(amountSpentDzd) ? amountSpentDzd : 0,
      documentName,
    });

    addAuditLog({
      actorEmail: user.email,
      action: 'CAMPAIGN_EXPENSE_REPORTED',
      entityType: 'campaign_update',
      summary: `Posted progress/expense report on ${campaign.publicCode}: ${title}.`,
    });

    res.status(201).json({ update });
  });

  // 14. Role-Scoped Dashboard Summary
  app.get('/api/dashboard/summary', requireAuth(), async (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const notifications = listNotificationsForUser(user.userId);

    if (user.role === 'donor') {
      let pledges = listDonationsByDonor(user.userId);
      const reqToken = extractRequestToken(req)?.token;
      const supabaseReader =
        createServerSupabaseAdmin() || (reqToken ? createServerSupabaseForToken(reqToken) : null);

      if (supabaseReader) {
        const { data: supaPledges } = await supabaseReader
          .from('donation_pledges')
          .select('*')
          .eq('donor_id', user.userId)
          .order('created_at', { ascending: false });

        if (supaPledges && supaPledges.length > 0) {
          const mappedSupa: DonationPledgeRecord[] = supaPledges.map((row: Record<string, unknown>) => {
            const matchedCampaign = row.case_code
              ? getCampaignById(String(row.case_code))
              : null;
            return {
              id: String(row.id),
              receiptNumber: String(row.receipt_number || row.id),
              donorId: String(row.donor_id),
              donorDisplayName: Boolean(row.is_anonymous)
                ? 'Anonymous Donor'
                : String(row.donor_display_name || user.fullName),
              isAnonymous: Boolean(row.is_anonymous),
              caseId: matchedCampaign?.id || String(row.case_code || row.case_id),
              caseCode: String(row.case_code || 'CASE'),
              amountDzd: Number(row.amount_dzd || 0),
              pledgeKind: (row.pledge_kind as PledgeKind) || 'zakat',
              paymentMethod: (row.payment_method as PaymentMethod) || 'pledge_intent',
              status:
                row.payment_status === 'pending_gateway'
                  ? 'pending_gateway'
                  : ((row.status as PledgeStatus) || 'recorded'),
              gatewayReference: row.gateway_reference ? String(row.gateway_reference) : null,
              isDemo: Boolean(row.is_demo),
              paymentMode: (row.payment_mode as PaymentMode) || 'pledge',
              emailConfirmationSent: true,
              message: row.message ? String(row.message) : null,
              createdAt: String(row.created_at),
            };
          });

          const seenReceipts = new Set(mappedSupa.map((p) => p.receiptNumber));
          pledges = [...mappedSupa, ...pledges.filter((p) => !seenReceipts.has(p.receiptNumber))];
        }
      }

      res.json({
        role: 'donor',
        pledges,
        totalPledgedDzd: pledges
          .filter((p) => p.status !== 'pending_gateway' && p.status !== 'cancelled')
          .reduce((sum, p) => sum + p.amountDzd, 0),
        notifications,
      });
      return;
    }

    if (user.role === 'beneficiary') {
      let requests = listAssistanceRequestsByUser(user.userId);
      let transfers = listTransfersForBeneficiary(user.userId);
      const reqToken = extractRequestToken(req)?.token;
      const supabaseReader =
        createServerSupabaseAdmin() || (reqToken ? createServerSupabaseForToken(reqToken) : null);

      if (supabaseReader) {
        try {
          const [supaReqRes, supaTrfRes] = await Promise.all([
            supabaseReader
              .from('assistance_requests')
              .select('*')
              .eq('beneficiary_user_id', user.userId)
              .order('created_at', { ascending: false }),
            supabaseReader
              .from('beneficiary_transfers')
              .select('*')
              .eq('beneficiary_user_id', user.userId)
              .order('created_at', { ascending: false }),
          ]);

          if (Array.isArray(supaReqRes.data) && supaReqRes.data.length > 0) {
            const seenTickets = new Set(requests.map((r) => r.referenceTicket));
            for (const row of supaReqRes.data) {
              const rec = row as Record<string, unknown>;
              const ticket = String(rec.reference_ticket || rec.id);
              if (seenTickets.has(ticket)) continue;
              seenTickets.add(ticket);
              requests.push({
                id: String(rec.id),
                referenceTicket: ticket,
                beneficiaryUserId: rec.beneficiary_user_id ? String(rec.beneficiary_user_id) : null,
                applicantFullName: rec.applicant_full_name ? String(rec.applicant_full_name) : null,
                category: (rec.category as CaseCategory) || 'general_sadaqah',
                wilaya: String(rec.wilaya || 'Algiers'),
                requestedAmountDzd: Number(rec.requested_amount_dzd || 0),
                householdSize: Number(rec.household_size || 1),
                situationSummary: String(rec.situation_summary || ''),
                payoutMethod: rec.payout_method ? (String(rec.payout_method) as PayoutMethod) : null,
                maskedPayoutAccount: rec.payout_account_number
                  ? maskAccountNumber(String(rec.payout_account_number))
                  : null,
                payoutBankName: rec.payout_bank_name ? String(rec.payout_bank_name) : null,
                documentFilename: rec.document_filename ? String(rec.document_filename) : null,
                linkedCaseId: rec.linked_case_id ? String(rec.linked_case_id) : null,
                status: (rec.status as CaseStatus) || 'pending_review',
                createdAt: String(rec.created_at || new Date().toISOString()),
              });
            }
          }

          if (Array.isArray(supaTrfRes.data) && supaTrfRes.data.length > 0) {
            const seenRefs = new Set(transfers.map((t) => t.referenceCode));
            for (const row of supaTrfRes.data) {
              const rec = row as Record<string, unknown>;
              const referenceCode = String(rec.reference_code || rec.id);
              if (seenRefs.has(referenceCode)) continue;
              seenRefs.add(referenceCode);
              transfers.push({
                id: String(rec.id),
                referenceCode,
                requestId: rec.request_id ? String(rec.request_id) : null,
                campaignId: rec.campaign_id ? String(rec.campaign_id) : null,
                campaignCode: null,
                beneficiaryUserId: rec.beneficiary_user_id ? String(rec.beneficiary_user_id) : null,
                beneficiaryDisplayLabel: String(rec.beneficiary_display_label || ''),
                payoutMethod: (rec.payout_method as PayoutMethod) || 'ccp',
                maskedDestination: String(rec.masked_destination || '•••• DEMO'),
                amountDzd: Number(rec.amount_dzd || 0),
                status: (rec.status as TransferStatus) || 'pending',
                isDemo: rec.is_demo !== undefined ? Boolean(rec.is_demo) : true,
                providerName: String(rec.provider_name || 'Algérie Poste CCP Transfer (DEMO MODE)'),
                receiptReference: String(rec.receipt_reference || referenceCode),
                adminNotes: rec.admin_notes ? String(rec.admin_notes) : null,
                createdAt: String(rec.created_at || new Date().toISOString()),
                completedAt: rec.completed_at ? String(rec.completed_at) : null,
              });
            }
          }
        } catch (err) {
          console.error('Supabase beneficiary dashboard merge fallback:', err);
        }
      }

      res.json({
        role: 'beneficiary',
        requests,
        transfers,
        notifications,
      });
      return;
    }

    if (user.role === 'organizer') {
      let campaigns = listOrganizerCampaigns(user.userId);
      const reqToken = extractRequestToken(req)?.token;
      const supabaseReader =
        createServerSupabaseAdmin() || (reqToken ? createServerSupabaseForToken(reqToken) : null);

      if (supabaseReader) {
        try {
          const { data: supaCampaigns } = await supabaseReader
            .from('beneficiary_cases')
            .select('*')
            .eq('organizer_id', user.userId)
            .order('created_at', { ascending: false });
          if (Array.isArray(supaCampaigns) && supaCampaigns.length > 0) {
            const mapped = supaCampaigns.map((raw) =>
              upsertMirroredCampaign(mapSupabaseCaseRow(raw as Record<string, unknown>))
            );
            campaigns = mergeCampaignCollections(campaigns, mapped);
          }
        } catch (err) {
          console.error('Supabase organizer dashboard merge fallback:', err);
        }
      }

      const campaignIds = new Set(campaigns.map((c) => c.id));
      const contributions = listAllDonations().filter((d) => campaignIds.has(d.caseId));
      res.json({
        role: 'organizer',
        organizerApproved: user.organizerApproved,
        campaigns,
        contributions,
        notifications,
      });
      return;
    }

    // Staff role (super_admin, admin, moderator) — scoped strictly by server-side RBAC permissions
    if (!isStaffRole(user.role)) {
      res.status(403).json({ error: 'Unsupported role.' });
      return;
    }

    touchAdminActivity(user.email);
    const canCampaigns = hasAdminPermission(user, 'manage_campaigns');
    const canRequests = hasAdminPermission(user, 'review_requests');
    const canUsers = hasAdminPermission(user, 'manage_users');
    const canReports = hasAdminPermission(user, 'report_suspicious_activity');
    const canFinance = hasAdminPermission(user, 'manage_donations_transactions');
    const canManageAdmins =
      user.role === 'super_admin' &&
      normalizeEmail(user.email) === getPlatformOwnerEmail() &&
      Boolean(user.isPlatformOwner);

    let allCampaigns = canCampaigns || canReports ? listAllCampaigns() : [];
    let reviewQueue = canRequests ? listAssistanceRequestsForAdmin() : [];
    let donations = canFinance ? listAllDonations() : [];
    let transfers = canFinance ? listBeneficiaryTransfers() : [];

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        if (canCampaigns || canReports) {
          const { data: supaCases } = await supabaseAdmin
            .from('beneficiary_cases')
            .select('*')
            .order('created_at', { ascending: false });
          if (Array.isArray(supaCases) && supaCases.length > 0) {
            const mapped = supaCases.map((raw) =>
              upsertMirroredCampaign(mapSupabaseCaseRow(raw as Record<string, unknown>))
            );
            allCampaigns = mergeCampaignCollections(allCampaigns, mapped);
          }
        }

        if (canRequests) {
          const { data: supaReqs } = await supabaseAdmin
            .from('assistance_requests')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200);
          if (Array.isArray(supaReqs) && supaReqs.length > 0) {
            const seenTickets = new Set(reviewQueue.map((r) => r.referenceTicket));
            for (const row of supaReqs) {
              const rec = row as Record<string, unknown>;
              const mirrored = upsertMirroredAssistanceRequest(rec);
              const ticket = String(rec.reference_ticket || rec.id);
              if (seenTickets.has(ticket)) continue;
              seenTickets.add(ticket);
              if (mirrored) {
                reviewQueue.push(mirrored);
              }
            }
          }
        }

        if (canFinance) {
          const [supaDonRes, supaTrfRes] = await Promise.all([
            supabaseAdmin
              .from('donation_pledges')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(200),
            supabaseAdmin
              .from('beneficiary_transfers')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(200),
          ]);

          if (Array.isArray(supaDonRes.data) && supaDonRes.data.length > 0) {
            const seenReceipts = new Set(donations.map((d) => d.receiptNumber));
            for (const row of supaDonRes.data) {
              const rec = row as Record<string, unknown>;
              const receiptNumber = String(rec.receipt_number || rec.id);
              if (seenReceipts.has(receiptNumber)) continue;
              seenReceipts.add(receiptNumber);
              donations.push({
                id: String(rec.id),
                receiptNumber,
                donorId: String(rec.donor_id || ''),
                donorDisplayName: Boolean(rec.is_anonymous)
                  ? 'Anonymous Donor'
                  : String(rec.donor_display_name || 'Donor'),
                isAnonymous: Boolean(rec.is_anonymous),
                caseId: String(rec.case_id || rec.case_code || ''),
                caseCode: String(rec.case_code || 'CASE'),
                amountDzd: Number(rec.amount_dzd || 0),
                pledgeKind: (rec.pledge_kind as PledgeKind) || 'zakat',
                paymentMethod: (rec.payment_method as PaymentMethod) || 'pledge_intent',
                status: (rec.status as PledgeStatus) || 'recorded',
                gatewayReference: rec.gateway_reference ? String(rec.gateway_reference) : null,
                isDemo: Boolean(rec.is_demo),
                paymentMode: (rec.payment_mode as PaymentMode) || 'pledge',
                emailConfirmationSent: true,
                message: rec.message ? String(rec.message) : null,
                createdAt: String(rec.created_at || new Date().toISOString()),
              });
            }
          }

          if (Array.isArray(supaTrfRes.data) && supaTrfRes.data.length > 0) {
            const seenRefs = new Set(transfers.map((t) => t.referenceCode));
            for (const row of supaTrfRes.data) {
              const rec = row as Record<string, unknown>;
              const referenceCode = String(rec.reference_code || rec.id);
              if (seenRefs.has(referenceCode)) continue;
              seenRefs.add(referenceCode);
              transfers.push({
                id: String(rec.id),
                referenceCode,
                requestId: rec.request_id ? String(rec.request_id) : null,
                campaignId: rec.campaign_id ? String(rec.campaign_id) : null,
                campaignCode: null,
                beneficiaryUserId: rec.beneficiary_user_id ? String(rec.beneficiary_user_id) : null,
                beneficiaryDisplayLabel: String(rec.beneficiary_display_label || ''),
                payoutMethod: (rec.payout_method as PayoutMethod) || 'ccp',
                maskedDestination: String(rec.masked_destination || '•••• DEMO'),
                amountDzd: Number(rec.amount_dzd || 0),
                status: (rec.status as TransferStatus) || 'pending',
                isDemo: rec.is_demo !== undefined ? Boolean(rec.is_demo) : true,
                providerName: String(rec.provider_name || 'Algérie Poste CCP Transfer (DEMO MODE)'),
                receiptReference: String(rec.receipt_reference || referenceCode),
                adminNotes: rec.admin_notes ? String(rec.admin_notes) : null,
                createdAt: String(rec.created_at || new Date().toISOString()),
                completedAt: rec.completed_at ? String(rec.completed_at) : null,
              });
            }
          }
        }
      } catch (err) {
        console.error('Supabase admin dashboard merge fallback:', err);
      }
    }

    const campaignsWithDocs = allCampaigns.map((c) => ({
      ...c,
      documents: hasAdminPermission(user, 'verify_documents') ? listCampaignDocuments(c.id) : [],
    }));

    let adminRoles = canManageAdmins ? listAdminRoles() : undefined;
    let adminInvitations = canManageAdmins ? listAdminInvitations() : undefined;
    if (canManageAdmins) {
      const mergedAdminData = await loadMergedAdminManagementData();
      adminRoles = mergedAdminData.admins;
      adminInvitations = mergedAdminData.invitations;
    }

    res.json({
      role: user.role,
      permissions: resolveEffectivePermissions(user.role, user.adminPermissions),
      isPlatformOwner: canManageAdmins,
      stats: getPlatformImpactStats(),
      reviewQueue,
      campaigns: campaignsWithDocs,
      users: canUsers ? listAllUsers() : [],
      fraudReports: canReports ? listFraudReports() : [],
      donations,
      transfers,
      auditLogs: canManageAdmins || user.role === 'admin' ? listAuditLogs(50) : [],
      adminManagement: canManageAdmins
        ? {
            totalAdmins: adminRoles!.length,
            activeAdmins: adminRoles!.filter((a) => a.isActive).length,
            pendingInvitations: adminInvitations!.filter((i) => i.status === 'pending').length,
            admins: adminRoles,
            invitations: adminInvitations,
          }
        : undefined,
      notifications,
      verifiedCaseCount: allCampaigns.filter((c) => PUBLIC_CAMPAIGN_STATUSES.includes(c.status)).length,
    });
  });

  // 15. Admin Verification & Management Routes (Strict Permission Enforcement)
  app.post('/api/admin/requests/:id/verify', requirePermission('approve_reject_requests'), async (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const reqId = req.params.id;
    let allRequests = listAssistanceRequestsForAdmin();
    let item = allRequests.find((r) => r.id === reqId);

    const supabaseAdmin = createServerSupabaseAdmin();
    if (!item && supabaseAdmin && isUuidString(reqId)) {
      const { data: remoteRow } = await supabaseAdmin
        .from('assistance_requests')
        .select('*')
        .eq('id', reqId)
        .maybeSingle();
      if (remoteRow) {
        item = upsertMirroredAssistanceRequest(remoteRow as Record<string, unknown>) || undefined;
      }
    }

    if (!item) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }
    if (item.status === 'verified' || item.status === 'fundraising') {
      res.status(409).json({ error: 'Request is already verified.' });
      return;
    }

    const newCode = generateAnonymizedCaseCode(item.category, getNextCampaignSequence());
    const result = verifyAssistanceRequestAndPublish(reqId, newCode);
    if (!result) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }

    await syncCampaignToSupabase(result.verifiedCase);
    if (supabaseAdmin && isUuidString(reqId)) {
      try {
        const { error: verifySyncErr } = await supabaseAdmin
          .from('assistance_requests')
          .update({ status: 'fundraising' })
          .eq('id', reqId);
        if (verifySyncErr) {
          await supabaseAdmin
            .from('assistance_requests')
            .update({ status: 'verified' })
            .eq('id', reqId);
        }
      } catch (err) {
        console.error('Supabase assistance request verify status sync fallback:', err);
      }
    }

    if (item.beneficiaryUserId) {
      addNotification({
        userId: item.beneficiaryUserId,
        title: `Request ${item.referenceTicket} Verified`,
        body: `Your file has been verified and published anonymously under code ${newCode}.`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: user.email,
      action: 'REQUEST_VERIFIED_AND_ANONYMIZED',
      entityType: 'beneficiary_case',
      summary: `Verified ${item.referenceTicket} and published anonymized code ${newCode} (${item.wilaya}).`,
    });

    res.json({ verifiedCase: result.verifiedCase, requestStatus: 'verified' });
  });

  app.post('/api/admin/requests/:id/reject', requirePermission('approve_reject_requests'), async (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const reqId = req.params.id;
    let rejected = rejectAssistanceRequest(reqId);

    const supabaseAdmin = createServerSupabaseAdmin();
    if (!rejected && supabaseAdmin && isUuidString(reqId)) {
      const { data: remoteRow } = await supabaseAdmin
        .from('assistance_requests')
        .select('*')
        .eq('id', reqId)
        .maybeSingle();
      if (remoteRow) {
        upsertMirroredAssistanceRequest(remoteRow as Record<string, unknown>);
        rejected = rejectAssistanceRequest(reqId);
      }
    }

    if (!rejected) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }

    if (supabaseAdmin && isUuidString(reqId)) {
      try {
        await supabaseAdmin
          .from('assistance_requests')
          .update({ status: 'rejected' })
          .eq('id', reqId);
      } catch (err) {
        console.error('Supabase assistance request reject status sync fallback:', err);
      }
    }

    if (rejected.beneficiaryUserId) {
      addNotification({
        userId: rejected.beneficiaryUserId,
        title: `Request ${rejected.referenceTicket} Rejected`,
        body: 'Your assistance request was not approved after verification review.',
        kind: 'verification',
      });
    }
    addAuditLog({
      actorEmail: user.email,
      action: 'REQUEST_REJECTED',
      entityType: 'assistance_request',
      summary: `Rejected assistance request ${rejected.referenceTicket} (${rejected.wilaya}).`,
    });
    res.json({ requestStatus: 'rejected', request: rejected });
  });

  app.post('/api/admin/campaigns/:id/decision', requirePermission('manage_campaigns'), async (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const campaign = await findCampaignAnywhere(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.', code: 'CAMPAIGN_NOT_FOUND' });
      return;
    }

    const decision = String(req.body?.decision || '');
    const notes = req.body?.notes ? String(req.body.notes).trim() : null;
    const statusMap: Record<string, CaseStatus> = {
      verify: 'verified',
      reject: 'rejected',
      close: 'closed',
    };
    const nextStatus = statusMap[decision];
    if (!nextStatus) {
      res.status(400).json({ error: 'Invalid campaign decision.' });
      return;
    }

    const updated = updateCampaignStatus(campaign.id, nextStatus, notes || campaign.verificationNotes);
    await syncCampaignToSupabase(updated);

    if (campaign.organizerId) {
      addNotification({
        userId: campaign.organizerId,
        title: `Campaign ${campaign.publicCode}: ${nextStatus}`,
        body: notes || `Administrator updated your campaign status to ${nextStatus}.`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: user.email,
      action: `CAMPAIGN_${nextStatus.toUpperCase()}`,
      entityType: 'campaign',
      summary: `Updated ${campaign.publicCode} status to ${nextStatus}.${notes ? ` Note: ${notes}` : ''}`,
    });

    res.json({ campaign: updated });
  });

  app.delete('/api/admin/campaigns/:id', requirePermission('manage_campaigns'), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const campaign = getCampaignById(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    if (campaign.status !== 'rejected' && campaign.status !== 'closed') {
      res.status(400).json({ error: 'Only rejected or closed campaigns can be deleted.' });
      return;
    }
    const deleted = deleteRejectedCampaign(campaign.id);
    if (!deleted) {
      res.status(409).json({
        error: 'Campaigns with recorded donations cannot be deleted for audit integrity.',
      });
      return;
    }
    addAuditLog({
      actorEmail: user.email,
      action: 'CAMPAIGN_DELETED',
      entityType: 'campaign',
      summary: `Removed ${campaign.publicCode} permanently after rejection.`,
    });
    res.json({ ok: true, id: campaign.id });
  });

  app.patch('/api/admin/users/:id', requirePermission('manage_users'), (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const targetId = req.params.id;
    const targetUser = findUserById(targetId);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    // Strict RBAC guard: cannot alter staff/Super Admin accounts or escalate roles through standard user management
    if (isStaffRole(targetUser.role) || normalizeEmail(targetUser.email) === getPlatformOwnerEmail()) {
      res.status(403).json({
        error: 'Administrator and Super Administrator accounts can only be managed by the Platform Owner in Manage Administrators.',
      });
      return;
    }
    if (req.body?.role !== undefined) {
      res.status(403).json({
        error: 'User role promotion is not permitted through standard user management.',
      });
      return;
    }

    const organizerApproved =
      req.body?.organizerApproved !== undefined ? Boolean(req.body.organizerApproved) : undefined;
    const accountStatus = req.body?.accountStatus as AccountStatus | undefined;

    const updated = adminUpdateUser(targetId, { organizerApproved, accountStatus });
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    addNotification({
      userId: updated.id,
      title: 'Account Verification Status Updated',
      body: `Organizer approved: ${updated.organizerApproved ? 'Yes' : 'No'} · Status: ${updated.accountStatus}.`,
      kind: 'system',
    });

    addAuditLog({
      actorEmail: adminUser.email,
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      summary: `Updated ${updated.email} (organizerApproved=${updated.organizerApproved}, status=${updated.accountStatus}).`,
    });

    res.json({ user: updated });
  });

  app.patch('/api/admin/reports/:id', requirePermission('report_suspicious_activity'), (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const nextStatus = String(req.body?.status || '') as 'open' | 'investigating' | 'resolved' | 'dismissed';
    if (!['open', 'investigating', 'resolved', 'dismissed'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid report status.' });
      return;
    }
    updateFraudReportStatus(req.params.id, nextStatus);
    addAuditLog({
      actorEmail: adminUser.email,
      action: 'FRAUD_REPORT_UPDATED',
      entityType: 'fraud_report',
      summary: `Marked report ${req.params.id.slice(0, 8)} as ${nextStatus}.`,
    });
    res.json({ ok: true });
  });

  // 15b. Super Administrator Exclusive Management Routes (Platform Owner ONLY)
  app.get('/api/admin/manage/overview', requireSuperAdmin(), async (_req: AuthenticatedRequest, res) => {
    const { admins, invitations } = await loadMergedAdminManagementData();
    const activityHistory = listAuditLogs(60);

    res.json({
      stats: {
        totalAdmins: admins.length,
        activeAdmins: admins.filter((a) => a.isActive).length,
        pendingInvitations: invitations.filter((i) => i.status === 'pending').length,
      },
      admins,
      invitations,
      activityHistory,
    });
  });

  app.post('/api/admin/manage/invitations', requireSuperAdmin(), async (req: AuthenticatedRequest, res) => {
    const superAdmin = req.sessionUser!;
    const email = normalizeEmail(String(req.body?.email || ''));
    const fullName = String(req.body?.fullName || email.split('@')[0] || 'Invited Admin').trim();
    const assignedRoleInput = String(req.body?.assignedRole || 'admin');

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid administrator email address.' });
      return;
    }
    if (email === getPlatformOwnerEmail()) {
      res.status(400).json({ error: 'Cannot invite the Platform Owner account.' });
      return;
    }
    if (assignedRoleInput === 'super_admin') {
      res.status(403).json({
        error: 'The Super Administrator role cannot be assigned or transferred through the dashboard.',
      });
      return;
    }
    if (assignedRoleInput !== 'admin' && assignedRoleInput !== 'moderator') {
      res.status(400).json({ error: 'Assigned role must be admin or moderator.' });
      return;
    }

    const supabaseAdmin = createServerSupabaseAdmin();
    const existingLocalAdmin = findAdminRoleByEmailOrUserId(email);
    const existingSupabaseAdmin = supabaseAdmin
      ? await findSupabaseAdminRoleRow(supabaseAdmin, '', email)
      : null;

    if (existingLocalAdmin || existingSupabaseAdmin) {
      res.status(409).json({ error: 'An administrator entry for this email already exists.' });
      return;
    }

    const assignedRole = assignedRoleInput as 'admin' | 'moderator';
    const permissions = sanitizePermissionsForRole(assignedRole, req.body?.permissions);
    const invitationId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const rawToken = createSignedInviteToken(
      {
        id: invitationId,
        email,
        fullName,
        assignedRole,
        permissions,
        invitedByEmail: superAdmin.email,
        expiresAt,
        createdAt,
      },
      INVITE_SIGNING_SECRET
    );
    const tokenHash = hashInviteToken(rawToken);

    const invitation = createAdminInvitation({
      id: invitationId,
      email,
      fullName,
      assignedRole,
      permissions,
      tokenHash,
      invitedByUserId: superAdmin.userId,
      invitedByEmail: superAdmin.email,
      expiresAt,
      createdAt,
    });

    if (supabaseAdmin) {
      try {
        // Revoke any earlier pending invitation for this email in Supabase
        await supabaseAdmin
          .from('admin_invitations')
          .update({ status: 'revoked' })
          .ilike('email', invitation.email)
          .eq('status', 'pending');

        const basePayload = {
          id: invitation.id,
          email: invitation.email,
          full_name: invitation.fullName,
          assigned_role: invitation.assignedRole,
          permissions: invitation.permissions,
          token_hash: tokenHash,
          status: 'pending',
          invited_by_user_id: resolveValidSupabaseUserUuid(superAdmin.userId),
          invited_by_email: superAdmin.email,
          expires_at: invitation.expiresAt,
          created_at: invitation.createdAt,
        };

        let { error: supaErr } = await supabaseAdmin.from('admin_invitations').insert(basePayload);
        if (supaErr && supaErr.code === '23503') {
          const retry = await supabaseAdmin.from('admin_invitations').insert({
            ...basePayload,
            invited_by_user_id: null,
          });
          supaErr = retry.error;
        }

        if (supaErr) {
          // Signed sdi1.* token still enables cross-instance verification even if 006 tables are not yet applied
          console.warn('Supabase admin_invitations table unavailable; continuing with signed invite token:', supaErr.message);
        }
      } catch (err) {
        console.warn('Supabase admin_invitations sync notice; continuing with signed invite token:', err);
      }
    }

    addAuditLog({
      actorEmail: superAdmin.email,
      action: 'ADMIN_INVITATION_SENT',
      entityType: 'admin_invitation',
      summary: `Invited ${email} as ${assignedRole} (${permissions.length} permissions).`,
    });

    res.status(201).json({
      invitation,
      acceptPath: `/accept-admin-invite?token=${rawToken}`,
    });
  });

  app.delete('/api/admin/manage/invitations/:id', requireSuperAdmin(), async (req: AuthenticatedRequest, res) => {
    const superAdmin = req.sessionUser!;
    const okLocal = revokeAdminInvitation(req.params.id);
    let okSupabase = false;

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin && isUuidString(req.params.id)) {
      const { data: updatedRows, error } = await supabaseAdmin
        .from('admin_invitations')
        .update({ status: 'revoked' })
        .eq('id', req.params.id)
        .eq('status', 'pending')
        .select('id');
      if (!error && Array.isArray(updatedRows) && updatedRows.length > 0) {
        okSupabase = true;
      }
    }

    if (!okLocal && !okSupabase) {
      res.status(404).json({ error: 'Pending invitation not found.' });
      return;
    }
    addAuditLog({
      actorEmail: superAdmin.email,
      action: 'ADMIN_INVITE_REVOKED',
      entityType: 'admin_invitation',
      summary: `Revoked pending administrator invitation ${req.params.id.slice(0, 8)}.`,
    });
    res.json({ ok: true });
  });

  app.patch('/api/admin/manage/admins/:id', requireSuperAdmin(), async (req: AuthenticatedRequest, res) => {
    const superAdmin = req.sessionUser!;
    const target = await resolveAdminRoleEverywhere(req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Administrator account not found.' });
      return;
    }

    const requestedNewRole =
      req.body?.adminRole !== undefined ? String(req.body.adminRole) : undefined;
    const guard = validateAdminMutationGuard({
      actorEmail: superAdmin.email,
      actorRole: superAdmin.role,
      targetEmail: target.email,
      targetIsPlatformOwner: target.isPlatformOwner,
      targetCurrentRole: target.adminRole,
      requestedNewRole,
      ownerEmail: getPlatformOwnerEmail(),
    });
    if (!guard.allowed) {
      res.status(403).json({ error: guard.error });
      return;
    }

    const nextRole = (requestedNewRole || target.adminRole) as 'admin' | 'moderator';
    const nextPermissions =
      req.body?.permissions !== undefined
        ? sanitizePermissionsForRole(nextRole, req.body.permissions)
        : sanitizePermissionsForRole(nextRole, target.permissions);
    const nextActive =
      req.body?.isActive !== undefined ? Boolean(req.body.isActive) : target.isActive;

    const updated = updateAdminRoleRecord(target.id, {
      adminRole: nextRole,
      permissions: nextPermissions,
      isActive: nextActive,
    });
    if (!updated) {
      res.status(403).json({ error: 'Protected Super Administrator record cannot be modified.' });
      return;
    }

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      if (isUuidString(target.id)) {
        await supabaseAdmin
          .from('admin_roles')
          .update({
            admin_role: nextRole,
            permissions: nextPermissions,
            is_active: nextActive,
          })
          .eq('id', target.id);
      }

      if (target.userId && isUuidString(target.userId)) {
        await supabaseAdmin.auth.admin
          .updateUserById(target.userId, {
            app_metadata: {
              admin_role: nextRole,
              admin_permissions: nextPermissions,
              admin_active: nextActive,
            },
          })
          .catch(() => {});

        await supabaseAdmin
          .from('profiles')
          .update({
            role: nextActive ? nextRole : 'donor',
            account_status: nextActive ? 'active' : 'suspended',
          })
          .eq('id', target.userId);
      }
    }

    addAuditLog({
      actorEmail: superAdmin.email,
      action: 'ADMIN_ROLE_UPDATED',
      entityType: 'admin_role',
      summary: `Updated ${updated.email} -> role=${updated.adminRole}, active=${updated.isActive}, permissions=${updated.permissions.length}.`,
    });

    res.json({ admin: updated });
  });

  app.delete('/api/admin/manage/admins/:id', requireSuperAdmin(), async (req: AuthenticatedRequest, res) => {
    const superAdmin = req.sessionUser!;
    const target = await resolveAdminRoleEverywhere(req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Administrator account not found.' });
      return;
    }

    const guard = validateAdminMutationGuard({
      actorEmail: superAdmin.email,
      actorRole: superAdmin.role,
      targetEmail: target.email,
      targetIsPlatformOwner: target.isPlatformOwner,
      targetCurrentRole: target.adminRole,
      ownerEmail: getPlatformOwnerEmail(),
    });
    if (!guard.allowed) {
      res.status(403).json({ error: guard.error });
      return;
    }

    const removed = removeAdminRoleRecord(target.id);
    if (!removed) {
      res.status(403).json({ error: 'Protected Super Administrator account cannot be removed.' });
      return;
    }

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      if (isUuidString(target.id)) {
        await supabaseAdmin.from('admin_roles').delete().eq('id', target.id);
      }
      if (target.userId && isUuidString(target.userId)) {
        await supabaseAdmin.auth.admin
          .updateUserById(target.userId, {
            app_metadata: {
              admin_role: null,
              admin_permissions: [],
              admin_active: false,
            },
          })
          .catch(() => {});

        await supabaseAdmin
          .from('profiles')
          .update({ role: 'donor', account_status: 'active' })
          .eq('id', target.userId);
      }
    }

    addAuditLog({
      actorEmail: superAdmin.email,
      action: 'ADMIN_REMOVED',
      entityType: 'admin_role',
      summary: `Removed administrator privileges for ${removed.email}.`,
    });

    res.json({ ok: true, id: removed.id });
  });

  // 16. Admin Feedback Management Routes (requires manage_feedback permission)
  app.get('/api/admin/feedback', requirePermission('manage_feedback'), async (_req: AuthenticatedRequest, res) => {
    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('feedback')
        .select('id, name, rating, category, message, created_at, status')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) {
        res.status(500).json({ error: 'Unable to load visitor feedback.' });
        return;
      }
      const items: FeedbackRecord[] = (data || []).map((row: Record<string, unknown>) => ({
        id: String(row.id),
        name: row.name ? String(row.name) : null,
        rating: Number(row.rating),
        category: row.category as FeedbackCategory,
        message: String(row.message),
        createdAt: String(row.created_at),
        status: (row.status as FeedbackStatus) || 'pending',
      }));
      res.json({ feedback: items });
      return;
    }

    res.json({ feedback: listAllFeedback() });
  });

  app.patch('/api/admin/feedback/:id', requirePermission('manage_feedback'), async (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const feedbackId = req.params.id;
    const nextStatus = String(req.body?.status || '') as FeedbackStatus;
    if (!ALLOWED_FEEDBACK_STATUSES.includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid feedback status.' });
      return;
    }

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('feedback')
        .update({ status: nextStatus })
        .eq('id', feedbackId)
        .select('id, name, rating, category, message, created_at, status')
        .maybeSingle();
      if (error) {
        res.status(500).json({ error: 'Unable to update feedback status.' });
        return;
      }
      if (!data) {
        res.status(404).json({ error: 'Feedback not found.' });
        return;
      }
      res.json({
        feedback: {
          id: String(data.id),
          name: data.name ? String(data.name) : null,
          rating: Number(data.rating),
          category: data.category as FeedbackCategory,
          message: String(data.message),
          createdAt: String(data.created_at),
          status: data.status as FeedbackStatus,
        },
      });
      return;
    }

    const updated = updateFeedbackStatus(feedbackId, nextStatus);
    if (!updated) {
      res.status(404).json({ error: 'Feedback not found.' });
      return;
    }

    addAuditLog({
      actorEmail: adminUser.email,
      action: 'FEEDBACK_STATUS_UPDATED',
      entityType: 'feedback',
      summary: `Marked visitor feedback ${feedbackId.slice(0, 8)} as ${nextStatus}.`,
    });

    res.json({ feedback: updated });
  });

  app.delete('/api/admin/feedback/:id', requirePermission('manage_feedback'), async (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const feedbackId = req.params.id;

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('feedback')
        .delete()
        .eq('id', feedbackId)
        .select('id');
      if (error) {
        res.status(500).json({ error: 'Unable to delete feedback.' });
        return;
      }
      if (!data || data.length === 0) {
        res.status(404).json({ error: 'Feedback not found.' });
        return;
      }
      res.json({ ok: true, id: feedbackId });
      return;
    }

    const deleted = deleteFeedback(feedbackId);
    if (!deleted) {
      res.status(404).json({ error: 'Feedback not found.' });
      return;
    }

    addAuditLog({
      actorEmail: adminUser.email,
      action: 'FEEDBACK_DELETED',
      entityType: 'feedback',
      summary: `Deleted inappropriate or resolved visitor feedback ${feedbackId.slice(0, 8)}.`,
    });

    res.json({ ok: true, id: feedbackId });
  });

  // 17. Direct Beneficiary Transfers (DEMO MODE Payouts) — requires manage_donations_transactions
  app.get('/api/admin/transfers', requirePermission('manage_donations_transactions'), (_req: AuthenticatedRequest, res) => {
    res.json({
      transfers: listBeneficiaryTransfers(),
      demoMode: true,
      demoNotice: DEMO_TRANSFER_NOTICE,
    });
  });

  app.post('/api/admin/transfers', requirePermission('manage_donations_transactions'), async (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const body = (req.body || {}) as Record<string, unknown>;

    const requestId = body.requestId ? String(body.requestId).trim() : null;
    const campaignIdInput = body.campaignId ? String(body.campaignId).trim() : null;
    const linkedRequest = requestId ? getPrivateRequestById(requestId) : null;
    const linkedCampaign = campaignIdInput
      ? getCampaignById(campaignIdInput)
      : linkedRequest?.linkedCaseId
        ? getCampaignById(linkedRequest.linkedCaseId)
        : null;

    if (requestId && !linkedRequest) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }
    if (campaignIdInput && !linkedCampaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    const payoutMethod: PayoutMethod =
      body.payoutMethod && ALLOWED_PAYOUT_METHODS.includes(body.payoutMethod as PayoutMethod)
        ? (body.payoutMethod as PayoutMethod)
        : linkedRequest?.payoutMethod || 'ccp';

    const destinationAccountNumber = body.destinationAccountNumber
      ? String(body.destinationAccountNumber).trim()
      : linkedRequest?.rawPayoutAccountNumber || null;

    const beneficiaryDisplayLabel = String(
      body.beneficiaryDisplayLabel ||
        linkedRequest?.applicantFullName ||
        linkedCampaign?.publicCode ||
        linkedRequest?.referenceTicket ||
        ''
    ).trim();

    const amountDzd = Number(body.amountDzd);
    const initialStatus: TransferStatus =
      body.status === 'completed' || body.status === 'processing' ? body.status : 'pending';
    const adminNotes = body.adminNotes ? String(body.adminNotes).trim().slice(0, 400) : null;

    const validationErrors = validateBeneficiaryTransferInput({
      amountDzd,
      payoutMethod,
      destinationAccountNumber: body.destinationAccountNumber ? destinationAccountNumber : undefined,
      beneficiaryDisplayLabel,
    });
    if (Object.keys(validationErrors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors: validationErrors });
      return;
    }

    const maskedDestination = destinationAccountNumber
      ? maskAccountNumber(destinationAccountNumber)
      : linkedRequest?.maskedPayoutAccount || '•••• DEMO';

    const transferId = crypto.randomUUID();
    const year = new Date().getFullYear();
    const hexRef = crypto.randomBytes(3).toString('hex').toUpperCase();
    const referenceCode = `TRF-${year}-${hexRef}`;
    const receiptReference = `RCPT-TRF-${year}-${hexRef}`;
    const providerName =
      payoutMethod === 'ccp'
        ? 'Algérie Poste CCP Transfer (DEMO MODE)'
        : 'Bank RIB Transfer (DEMO MODE)';

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from('beneficiary_transfers').insert({
          id: transferId,
          reference_code: referenceCode,
          request_id: linkedRequest?.id || null,
          beneficiary_user_id: linkedRequest?.beneficiaryUserId || null,
          beneficiary_display_label: beneficiaryDisplayLabel,
          payout_method: payoutMethod,
          masked_destination: maskedDestination,
          amount_dzd: Math.round(amountDzd),
          status: initialStatus,
          is_demo: true,
          provider_name: providerName,
          receipt_reference: receiptReference,
          admin_notes: adminNotes,
          initiated_by: adminUser.userId,
          completed_at: initialStatus === 'completed' ? new Date().toISOString() : null,
        });
      } catch (err) {
        console.error('Supabase transfer insert fallback:', err);
      }
    }

    const created = createBeneficiaryTransfer({
      id: transferId,
      referenceCode,
      receiptReference,
      requestId: linkedRequest?.id || null,
      campaignId: linkedCampaign?.id || null,
      campaignCode: linkedCampaign?.publicCode || null,
      beneficiaryUserId: linkedRequest?.beneficiaryUserId || null,
      beneficiaryDisplayLabel,
      payoutMethod,
      maskedDestination,
      amountDzd,
      status: initialStatus,
      isDemo: true,
      providerName,
      adminNotes,
      initiatedBy: adminUser.email,
    });

    if (linkedRequest?.beneficiaryUserId) {
      addNotification({
        userId: linkedRequest.beneficiaryUserId,
        title: `Transfer ${referenceCode} (${initialStatus})`,
        body: `${DEMO_TRANSFER_NOTICE} · ${Math.round(amountDzd)} DZD to ${maskedDestination}.`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: adminUser.email,
      action: 'BENEFICIARY_TRANSFER_CREATED',
      entityType: 'beneficiary_transfer',
      summary: `Initiated DEMO transfer ${referenceCode} (${Math.round(amountDzd)} DZD via ${payoutMethod} to ${maskedDestination}, status=${initialStatus}).`,
    });

    res.status(201).json({
      transfer: created,
      demoNotice: DEMO_TRANSFER_NOTICE,
    });
  });

  app.patch('/api/admin/transfers/:id', requirePermission('manage_donations_transactions'), async (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const transferId = req.params.id;
    const nextStatus = String(req.body?.status || '') as TransferStatus;
    const adminNotes =
      req.body?.adminNotes !== undefined ? String(req.body.adminNotes).trim().slice(0, 400) : undefined;

    if (!ALLOWED_TRANSFER_STATUSES.includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid transfer status.' });
      return;
    }

    const updated = updateBeneficiaryTransferStatus(transferId, nextStatus, adminNotes);
    if (!updated) {
      res.status(404).json({ error: 'Transfer record not found.' });
      return;
    }

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        await supabaseAdmin
          .from('beneficiary_transfers')
          .update({
            status: nextStatus,
            admin_notes: updated.adminNotes,
            completed_at: updated.completedAt,
          })
          .eq('id', transferId);
      } catch (err) {
        console.error('Supabase transfer status update fallback:', err);
      }
    }

    if (updated.beneficiaryUserId && nextStatus === 'completed') {
      addNotification({
        userId: updated.beneficiaryUserId,
        title: `Transfer Completed · ${updated.referenceCode}`,
        body: `Your assistance transfer (${updated.amountDzd} DZD to ${updated.maskedDestination}) has been marked completed (DEMO MODE).`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: adminUser.email,
      action: `TRANSFER_${nextStatus.toUpperCase()}`,
      entityType: 'beneficiary_transfer',
      summary: `Updated DEMO transfer ${updated.referenceCode} to ${nextStatus} (${updated.maskedDestination}).`,
    });

    res.json({ transfer: updated, demoNotice: DEMO_TRANSFER_NOTICE });
  });

  // 18. Admin Transaction Reports Export (CSV / JSON, strict PII & formula-injection protection)
  app.get('/api/admin/reports/export', requirePermission('manage_donations_transactions'), (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const reportType = String(req.query.type || 'all');
    const format = String(req.query.format || 'csv');

    const donations = listAllDonations();
    const transfers = listBeneficiaryTransfers();

    addAuditLog({
      actorEmail: adminUser.email,
      action: 'TRANSACTION_REPORT_EXPORTED',
      entityType: 'report',
      summary: `Exported ${reportType} transaction report (${format.toUpperCase()}).`,
    });

    if (format === 'json') {
      res.json({
        generatedAt: new Date().toISOString(),
        stats: getPlatformImpactStats(),
        donations: reportType === 'transfers' ? [] : donations,
        transfers: reportType === 'donations' ? [] : transfers,
      });
      return;
    }

    const header = [
      'RecordType',
      'Reference',
      'TargetCode',
      'Counterparty',
      'MethodOrDestination',
      'AmountDZD',
      'Status',
      'Mode',
      'Date',
    ].map(escapeCsvCell);

    const rows: string[] = [header.join(',')];

    if (reportType !== 'transfers') {
      for (const d of donations) {
        rows.push(
          [
            'DONATION',
            d.receiptNumber,
            d.caseCode,
            d.isAnonymous ? 'Anonymous Donor' : d.donorDisplayName,
            d.paymentMethod,
            d.amountDzd,
            d.status,
            d.isDemo || d.paymentMode === 'demo' ? 'DEMO_MODE' : d.paymentMode || 'pledge',
            d.createdAt,
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    }

    if (reportType !== 'donations') {
      for (const tr of transfers) {
        rows.push(
          [
            'BENEFICIARY_TRANSFER',
            tr.referenceCode,
            tr.campaignCode || tr.requestId || 'DIRECT',
            tr.beneficiaryDisplayLabel,
            `${tr.payoutMethod.toUpperCase()} ${tr.maskedDestination}`,
            tr.amountDzd,
            tr.status,
            tr.isDemo ? 'DEMO_MODE' : 'LIVE',
            tr.completedAt || tr.createdAt,
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    }

    const csvBody = '\uFEFF' + rows.join('\r\n');
    const filename = `sadaqati-report-${reportType}-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvBody);
  });

  // Ensure unmatched /api/* routes and API errors always return JSON rather than HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (!res.headersSent) {
      const errObj = err as { status?: number; statusCode?: number; message?: string } | null;
      const rawStatus = Number(errObj?.status ?? errObj?.statusCode ?? 500);
      const status = Number.isFinite(rawStatus) && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
      const message =
        status < 500 && errObj?.message
          ? errObj.message
          : status === 413
            ? 'Uploaded payload is too large.'
            : 'Internal server error.';
      res.status(status).json({ error: message });
    }
  });

  // Mount Vite dev middleware or production static assets when running standalone Node server
  if (options.mountFrontend !== false) {
    const distPath = path.resolve(__dirname, 'dist');
    const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);
    if (isProd) {
      app.use(express.static(distPath));
      app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          next();
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  return app;
}

const isDirectEntrypoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (!IS_VERCEL && isDirectEntrypoint) {
  createApiApp({ mountFrontend: true })
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Sadaqati server running on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}

