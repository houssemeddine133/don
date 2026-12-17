import type {
  AccountStatus,
  AdminPermission,
  AdminStaffRole,
  Locale,
  UserProfile,
  UserRole,
} from '../types/database';

export const INITIAL_SUPER_ADMIN_EMAIL = 'houssemmhr213@gmail.com';

export const ADMIN_STAFF_ROLES: readonly AdminStaffRole[] = [
  'super_admin',
  'admin',
  'moderator',
];

export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  'manage_admins',
  'manage_platform_settings',
  'review_requests',
  'approve_reject_requests',
  'verify_documents',
  'manage_campaigns',
  'manage_beneficiaries',
  'manage_donations_transactions',
  'manage_users',
  'report_suspicious_activity',
  'manage_feedback',
  'view_statistics',
];

// Permissions that may be assigned to delegated Admin / Moderator roles (never manage_admins or manage_platform_settings)
export const ASSIGNABLE_DELEGATED_PERMISSIONS: readonly AdminPermission[] = [
  'review_requests',
  'approve_reject_requests',
  'verify_documents',
  'manage_campaigns',
  'manage_beneficiaries',
  'manage_donations_transactions',
  'manage_users',
  'report_suspicious_activity',
  'manage_feedback',
  'view_statistics',
];

export const MODERATOR_ALLOWED_PERMISSIONS: readonly AdminPermission[] = [
  'review_requests',
  'verify_documents',
  'report_suspicious_activity',
  'manage_feedback',
  'view_statistics',
];

export const DEFAULT_ROLE_PERMISSIONS: Record<AdminStaffRole, readonly AdminPermission[]> = {
  super_admin: ALL_ADMIN_PERMISSIONS,
  admin: [
    'review_requests',
    'approve_reject_requests',
    'verify_documents',
    'manage_campaigns',
    'manage_beneficiaries',
    'manage_donations_transactions',
    'manage_users',
    'report_suspicious_activity',
    'manage_feedback',
    'view_statistics',
  ],
  moderator: [
    'review_requests',
    'verify_documents',
    'report_suspicious_activity',
    'manage_feedback',
    'view_statistics',
  ],
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isStaffRole(role?: string | null): role is AdminStaffRole {
  return role === 'super_admin' || role === 'admin' || role === 'moderator';
}

export function sanitizePermissionsForRole(
  targetRole: 'admin' | 'moderator',
  requested?: readonly string[] | null
): AdminPermission[] {
  const allowedSet = new Set<AdminPermission>(
    targetRole === 'moderator' ? MODERATOR_ALLOWED_PERMISSIONS : ASSIGNABLE_DELEGATED_PERMISSIONS
  );

  if (!Array.isArray(requested) || requested.length === 0) {
    return [...DEFAULT_ROLE_PERMISSIONS[targetRole]];
  }

  const sanitized: AdminPermission[] = [];
  for (const perm of requested) {
    if (allowedSet.has(perm as AdminPermission) && !sanitized.includes(perm as AdminPermission)) {
      sanitized.push(perm as AdminPermission);
    }
  }

  return sanitized.length > 0 ? sanitized : [...DEFAULT_ROLE_PERMISSIONS[targetRole]];
}

export function resolveEffectivePermissions(
  role?: UserRole | null,
  explicitPermissions?: readonly AdminPermission[] | null
): AdminPermission[] {
  if (!isStaffRole(role)) return [];
  if (role === 'super_admin') {
    return [...ALL_ADMIN_PERMISSIONS];
  }
  if (Array.isArray(explicitPermissions) && explicitPermissions.length > 0) {
    return sanitizePermissionsForRole(role, explicitPermissions);
  }
  return [...DEFAULT_ROLE_PERMISSIONS[role]];
}

export function hasAdminPermission(
  user: { role?: UserRole | null; adminPermissions?: readonly AdminPermission[] | null } | null | undefined,
  permission: AdminPermission
): boolean {
  if (!user || !isStaffRole(user.role)) return false;
  if (user.role === 'super_admin') return true;
  const effective = resolveEffectivePermissions(user.role, user.adminPermissions);
  return effective.includes(permission);
}

export interface SupabaseAuthUserLike {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
  app_metadata?: Record<string, unknown> | null;
  created_at?: string | null;
}

export function buildSupabaseUserProfile(params: {
  supaUser: SupabaseAuthUserLike;
  profileRow?: Record<string, unknown> | null;
  adminRoleRow?: Record<string, unknown> | null;
  ownerEmail?: string;
}): { profile: UserProfile | null; blockedError?: string } {
  const { supaUser, profileRow, adminRoleRow } = params;
  const email = normalizeEmail(supaUser.email || '');
  const ownerEmail = normalizeEmail(params.ownerEmail || INITIAL_SUPER_ADMIN_EMAIL);
  const isOwner = Boolean(email && email === ownerEmail);

  if (!isOwner && profileRow?.account_status === 'suspended') {
    return {
      profile: null,
      blockedError: 'This account has been suspended by an administrator.',
    };
  }
  if (!isOwner && adminRoleRow && adminRoleRow.is_active === false) {
    return {
      profile: null,
      blockedError: 'This administrator account has been deactivated by the Super Admin.',
    };
  }

  const appMeta = (supaUser.app_metadata || {}) as Record<string, unknown>;
  const hasAppMetaAdmin =
    !isOwner &&
    !adminRoleRow &&
    (appMeta.admin_role === 'admin' || appMeta.admin_role === 'moderator');

  if (hasAppMetaAdmin && appMeta.admin_active === false) {
    return {
      profile: null,
      blockedError: 'This administrator account has been deactivated by the Super Admin.',
    };
  }

  const meta = (supaUser.user_metadata || {}) as Record<string, unknown>;
  const rawMetaRole = String(meta.role || 'donor');
  const safeMetaRole: UserRole =
    rawMetaRole === 'organizer' || rawMetaRole === 'beneficiary' || rawMetaRole === 'donor'
      ? rawMetaRole
      : 'donor';

  let resolvedRole: UserRole = (profileRow?.role as UserRole) || safeMetaRole;
  let adminPermissions: AdminPermission[] | undefined;
  let isPlatformOwner = false;

  if (isOwner) {
    resolvedRole = 'super_admin';
    adminPermissions = [...ALL_ADMIN_PERMISSIONS];
    isPlatformOwner = true;
  } else if (adminRoleRow && adminRoleRow.is_active !== false) {
    const delegatedRole: 'admin' | 'moderator' =
      adminRoleRow.admin_role === 'moderator' ? 'moderator' : 'admin';
    resolvedRole = delegatedRole;
    adminPermissions = sanitizePermissionsForRole(
      delegatedRole,
      Array.isArray(adminRoleRow.permissions) ? (adminRoleRow.permissions as string[]) : undefined
    );
  } else if (hasAppMetaAdmin) {
    const delegatedRole: 'admin' | 'moderator' =
      appMeta.admin_role === 'moderator' ? 'moderator' : 'admin';
    resolvedRole = delegatedRole;
    adminPermissions = sanitizePermissionsForRole(
      delegatedRole,
      Array.isArray(appMeta.admin_permissions) ? (appMeta.admin_permissions as string[]) : undefined
    );
  } else if (resolvedRole === 'admin' || resolvedRole === 'moderator') {
    adminPermissions = resolveEffectivePermissions(resolvedRole);
  } else if (resolvedRole === 'super_admin') {
    resolvedRole = 'donor';
  }

  const preferredLocaleRaw = String(profileRow?.preferred_locale || meta.preferred_locale || 'ar');
  const preferredLocale: Locale =
    preferredLocaleRaw === 'fr' || preferredLocaleRaw === 'en' ? preferredLocaleRaw : 'ar';

  const accountStatus: AccountStatus = isOwner
    ? 'active'
    : (profileRow?.account_status as AccountStatus) || 'active';

  const organizerApproved = isOwner
    ? true
    : profileRow?.organizer_approved !== undefined
      ? Boolean(profileRow.organizer_approved)
      : resolvedRole !== 'organizer';

  return {
    profile: {
      id: supaUser.id,
      email,
      role: resolvedRole,
      adminPermissions,
      isPlatformOwner,
      fullName: String(profileRow?.full_name || meta.full_name || email || 'Member'),
      wilaya: profileRow?.wilaya
        ? String(profileRow.wilaya)
        : meta.wilaya
          ? String(meta.wilaya)
          : null,
      country: String(profileRow?.country || meta.country || 'Algeria'),
      preferredLocale,
      organizerApproved,
      accountStatus,
      createdAt: String(
        profileRow?.created_at || supaUser.created_at || new Date().toISOString()
      ),
    },
  };
}

export function validateAdminMutationGuard(params: {
  actorEmail: string;
  actorRole: UserRole;
  targetEmail: string;
  targetIsPlatformOwner: boolean;
  targetCurrentRole: AdminStaffRole;
  requestedNewRole?: string;
  ownerEmail?: string;
}): { allowed: boolean; error?: string } {
  const ownerEmail = normalizeEmail(params.ownerEmail || INITIAL_SUPER_ADMIN_EMAIL);
  const actorEmail = normalizeEmail(params.actorEmail);
  const targetEmail = normalizeEmail(params.targetEmail);

  if (params.actorRole !== 'super_admin' || actorEmail !== ownerEmail) {
    return {
      allowed: false,
      error: 'Only the Platform Owner (Super Administrator) can manage administrator accounts.',
    };
  }

  if (targetEmail === actorEmail) {
    return {
      allowed: false,
      error: 'Administrators cannot modify, deactivate, or remove their own role.',
    };
  }

  if (
    params.targetIsPlatformOwner ||
    params.targetCurrentRole === 'super_admin' ||
    targetEmail === ownerEmail
  ) {
    return {
      allowed: false,
      error: 'The Super Administrator / Platform Owner account cannot be modified, demoted, deactivated, or removed.',
    };
  }

  if (params.requestedNewRole && params.requestedNewRole === 'super_admin') {
    return {
      allowed: false,
      error: 'The Super Administrator role cannot be assigned or transferred through the dashboard.',
    };
  }

  if (
    params.requestedNewRole &&
    params.requestedNewRole !== 'admin' &&
    params.requestedNewRole !== 'moderator'
  ) {
    return {
      allowed: false,
      error: 'Assigned administrator role must be admin or moderator.',
    };
  }

  return { allowed: true };
}
