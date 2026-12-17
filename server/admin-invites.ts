import crypto from 'node:crypto';
import {
  normalizeEmail,
  resolveEffectivePermissions,
  sanitizePermissionsForRole,
} from '../src/lib/admin-rbac.ts';
import type {
  AdminInvitationRecord,
  AdminInvitationStatus,
  AdminPermission,
  AdminRoleRecord,
  AdminStaffRole,
} from '../src/types/database.ts';

const fallbackSecrets = new Map<string, string>();

// Derive a stable HMAC secret across serverless instances when persistent env keys exist
export function deriveServerSecret(
  purpose: string,
  env: Record<string, string | undefined> = process.env
): string {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit) {
    return crypto.createHash('sha256').update(`${explicit}:${purpose}`).digest('hex');
  }

  const persistentSeed =
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    env.VITE_SUPABASE_ANON_KEY?.trim() ||
    env.SUPABASE_URL?.trim();

  if (persistentSeed) {
    return crypto
      .createHash('sha256')
      .update(`sadaqati:${purpose}:${persistentSeed}`)
      .digest('hex');
  }

  const existing = fallbackSecrets.get(purpose);
  if (existing) return existing;
  const generated = crypto.randomBytes(32).toString('hex');
  fallbackSecrets.set(purpose, generated);
  return generated;
}

// Extract and trim an invitation token, even if a user accidentally pasted a full invite URL
export function normalizeInviteToken(rawInput: unknown): string {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('?token=')) {
    try {
      const parsed = trimmed.startsWith('http')
        ? new URL(trimmed)
        : new URL(trimmed, 'https://sadaqati.local');
      const queryToken = parsed.searchParams.get('token');
      if (queryToken && queryToken.trim()) {
        return queryToken.trim();
      }
    } catch {
      // Fall back to trimmed raw value
    }
  }

  return trimmed;
}

export function hashInviteToken(rawToken: string): string {
  return crypto.createHash('sha256').update(normalizeInviteToken(rawToken)).digest('hex');
}

export interface SignedInvitePayload {
  id: string;
  email: string;
  fullName: string;
  assignedRole: 'admin' | 'moderator';
  permissions: AdminPermission[];
  invitedByEmail: string;
  expiresAt: string;
  createdAt: string;
}

export function createSignedInviteToken(
  payload: SignedInvitePayload,
  secret: string
): string {
  const normalizedRole: 'admin' | 'moderator' =
    payload.assignedRole === 'moderator' ? 'moderator' : 'admin';
  const compact = {
    id: payload.id,
    e: normalizeEmail(payload.email),
    n: payload.fullName.trim(),
    r: normalizedRole,
    p: sanitizePermissionsForRole(normalizedRole, payload.permissions),
    by: normalizeEmail(payload.invitedByEmail),
    exp: payload.expiresAt,
    iat: payload.createdAt,
  };
  const encoded = Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`sdi1.${encoded}`).digest('base64url');
  return `sdi1.${encoded}.${sig}`;
}

export function verifySignedInviteToken(
  rawInput: unknown,
  secret: string
): AdminInvitationRecord | null {
  const token = normalizeInviteToken(rawInput);
  if (!token.startsWith('sdi1.')) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`sdi1.${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      id?: string;
      e?: string;
      n?: string;
      r?: string;
      p?: string[];
      by?: string;
      exp?: string;
      iat?: string;
    };

    if (!decoded.id || !decoded.e || !decoded.exp) return null;
    const assignedRole: 'admin' | 'moderator' =
      decoded.r === 'moderator' ? 'moderator' : 'admin';
    const expiresMs = new Date(decoded.exp).getTime();
    const isExpired = Number.isFinite(expiresMs) && expiresMs < Date.now();

    return {
      id: String(decoded.id),
      email: normalizeEmail(decoded.e),
      fullName: String(decoded.n || 'Invited Administrator'),
      assignedRole,
      permissions: sanitizePermissionsForRole(assignedRole, decoded.p),
      status: isExpired ? 'expired' : 'pending',
      invitedByEmail: normalizeEmail(decoded.by || ''),
      expiresAt: String(decoded.exp),
      acceptedAt: null,
      createdAt: String(decoded.iat || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export function parseAdminPermissionsField(
  raw: unknown,
  role: AdminStaffRole
): AdminPermission[] {
  if (role === 'super_admin') {
    return resolveEffectivePermissions('super_admin');
  }

  if (Array.isArray(raw)) {
    return sanitizePermissionsForRole(role, raw);
  }

  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return sanitizePermissionsForRole(role, parsed);
      }
    } catch {
      // Ignore malformed JSON and fall back to defaults
    }
  }

  return resolveEffectivePermissions(role);
}

export function mapSupabaseAdminInvitationRow(
  row: Record<string, unknown>
): AdminInvitationRecord {
  const assignedRole: 'admin' | 'moderator' =
    row.assigned_role === 'moderator' ? 'moderator' : 'admin';
  const rawStatus = (row.status as AdminInvitationStatus) || 'pending';
  const expiresAt = String(row.expires_at || new Date().toISOString());
  const expiresMs = new Date(expiresAt).getTime();
  const isExpired =
    rawStatus === 'pending' && Number.isFinite(expiresMs) && expiresMs < Date.now();

  return {
    id: String(row.id),
    email: String(row.email || '').trim().toLowerCase(),
    fullName: String(row.full_name || 'Invited Administrator'),
    assignedRole,
    permissions: parseAdminPermissionsField(
      row.permissions ?? row.permissions_json,
      assignedRole
    ),
    status: isExpired ? 'expired' : rawStatus,
    invitedByEmail: String(row.invited_by_email || ''),
    expiresAt,
    acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapSupabaseAdminRoleRow(row: Record<string, unknown>): AdminRoleRecord {
  const adminRole: AdminStaffRole =
    row.admin_role === 'super_admin' ||
    row.admin_role === 'admin' ||
    row.admin_role === 'moderator'
      ? row.admin_role
      : 'moderator';

  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : null,
    email: String(row.email || '').trim().toLowerCase(),
    fullName: String(row.full_name || 'Administrator'),
    adminRole,
    permissions: parseAdminPermissionsField(
      row.permissions ?? row.permissions_json,
      adminRole
    ),
    isActive: row.is_active !== undefined ? Boolean(row.is_active) : true,
    isPlatformOwner: Boolean(row.is_platform_owner),
    invitedBy: row.invited_by ? String(row.invited_by) : null,
    addedAt: String(row.added_at || new Date().toISOString()),
    lastActivityAt: row.last_activity_at ? String(row.last_activity_at) : null,
  };
}

export function mergeAdminInvitations(
  remote: AdminInvitationRecord[],
  local: AdminInvitationRecord[]
): AdminInvitationRecord[] {
  const byId = new Map<string, AdminInvitationRecord>();
  for (const item of local) {
    byId.set(item.id, item);
  }
  for (const item of remote) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function mergeAdminRoles(
  remote: AdminRoleRecord[],
  local: AdminRoleRecord[]
): AdminRoleRecord[] {
  const byEmail = new Map<string, AdminRoleRecord>();
  for (const item of local) {
    byEmail.set(item.email.trim().toLowerCase(), item);
  }
  for (const item of remote) {
    byEmail.set(item.email.trim().toLowerCase(), item);
  }
  return Array.from(byEmail.values()).sort((a, b) => {
    if (a.isPlatformOwner !== b.isPlatformOwner) {
      return a.isPlatformOwner ? -1 : 1;
    }
    return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
  });
}

export function isSupabaseDuplicateUserError(
  err: { code?: string | null; message?: string | null } | null | undefined
): boolean {
  if (!err) return false;
  const code = String(err.code || '').toLowerCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'email_exists' ||
    code === 'user_already_exists' ||
    msg.includes('already been registered') ||
    msg.includes('already registered') ||
    msg.includes('already exists')
  );
}
