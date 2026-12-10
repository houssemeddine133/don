import type { AdminPermission, AdminStaffRole, UserRole } from '../types/database';

export const INITIAL_SUPER_ADMIN_EMAIL = 'houssemmaamar65@gmail.com';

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
