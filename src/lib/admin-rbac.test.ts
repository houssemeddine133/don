import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ADMIN_PERMISSIONS,
  INITIAL_SUPER_ADMIN_EMAIL,
  buildSupabaseUserProfile,
  hasAdminPermission,
  isStaffRole,
  resolveEffectivePermissions,
  sanitizePermissionsForRole,
  validateAdminMutationGuard,
} from './admin-rbac';

test('INITIAL_SUPER_ADMIN_EMAIL is locked to the platform owner email', () => {
  assert.equal(INITIAL_SUPER_ADMIN_EMAIL, 'houssemmhr213@gmail.com');
});

test('isStaffRole recognizes super_admin, admin, and moderator only', () => {
  assert.equal(isStaffRole('super_admin'), true);
  assert.equal(isStaffRole('admin'), true);
  assert.equal(isStaffRole('moderator'), true);
  assert.equal(isStaffRole('organizer'), false);
  assert.equal(isStaffRole('beneficiary'), false);
  assert.equal(isStaffRole('donor'), false);
  assert.equal(isStaffRole(null), false);
});

test('sanitizePermissionsForRole blocks privilege escalation to manage_admins or manage_platform_settings', () => {
  const adminPerms = sanitizePermissionsForRole('admin', [
    'manage_admins',
    'manage_platform_settings',
    'manage_campaigns',
    'review_requests',
  ]);
  assert.equal(adminPerms.includes('manage_admins'), false);
  assert.equal(adminPerms.includes('manage_platform_settings'), false);
  assert.deepEqual(adminPerms, ['manage_campaigns', 'review_requests']);

  const modPerms = sanitizePermissionsForRole('moderator', [
    'manage_admins',
    'manage_donations_transactions',
    'manage_campaigns',
    'verify_documents',
    'report_suspicious_activity',
  ]);
  assert.equal(modPerms.includes('manage_admins'), false);
  assert.equal(modPerms.includes('manage_donations_transactions'), false);
  assert.equal(modPerms.includes('manage_campaigns'), false);
  assert.deepEqual(modPerms, ['verify_documents', 'report_suspicious_activity']);
});

test('resolveEffectivePermissions grants full permissions only to super_admin', () => {
  const superPerms = resolveEffectivePermissions('super_admin');
  assert.equal(superPerms.length, ALL_ADMIN_PERMISSIONS.length);

  assert.equal(hasAdminPermission({ role: 'super_admin' }, 'manage_admins'), true);
  assert.equal(hasAdminPermission({ role: 'admin', adminPermissions: ALL_ADMIN_PERMISSIONS }, 'manage_admins'), false);
  assert.equal(hasAdminPermission({ role: 'moderator' }, 'manage_donations_transactions'), false);
  assert.equal(hasAdminPermission({ role: 'moderator' }, 'verify_documents'), true);
  assert.equal(hasAdminPermission({ role: 'donor' }, 'review_requests'), false);
});

test('validateAdminMutationGuard prevents non-super-admins, self-modification, and owner deletion/demotion', () => {
  // Normal admin cannot add or modify admins
  const nonSuper = validateAdminMutationGuard({
    actorEmail: 'other-admin@sadaqati.dz',
    actorRole: 'admin',
    targetEmail: 'mod@sadaqati.dz',
    targetIsPlatformOwner: false,
    targetCurrentRole: 'moderator',
  });
  assert.equal(nonSuper.allowed, false);

  // Even a rogue super_admin email mismatch is blocked
  const mismatchOwner = validateAdminMutationGuard({
    actorEmail: 'spoof@example.org',
    actorRole: 'super_admin',
    targetEmail: 'mod@sadaqati.dz',
    targetIsPlatformOwner: false,
    targetCurrentRole: 'moderator',
  });
  assert.equal(mismatchOwner.allowed, false);

  // Super Admin cannot modify or deactivate themselves
  const selfMutate = validateAdminMutationGuard({
    actorEmail: 'houssemmhr213@gmail.com',
    actorRole: 'super_admin',
    targetEmail: 'houssemmhr213@gmail.com',
    targetIsPlatformOwner: true,
    targetCurrentRole: 'super_admin',
  });
  assert.equal(selfMutate.allowed, false);

  // Cannot transfer or assign super_admin via dashboard
  const transferSuper = validateAdminMutationGuard({
    actorEmail: 'houssemmhr213@gmail.com',
    actorRole: 'super_admin',
    targetEmail: 'admin2@sadaqati.dz',
    targetIsPlatformOwner: false,
    targetCurrentRole: 'admin',
    requestedNewRole: 'super_admin',
  });
  assert.equal(transferSuper.allowed, false);

  // Valid Super Admin mutation against normal admin succeeds
  const valid = validateAdminMutationGuard({
    actorEmail: 'houssemmhr213@gmail.com',
    actorRole: 'super_admin',
    targetEmail: 'admin2@sadaqati.dz',
    targetIsPlatformOwner: false,
    targetCurrentRole: 'admin',
    requestedNewRole: 'moderator',
  });
  assert.equal(valid.allowed, true);
});

test('buildSupabaseUserProfile preserves Platform Owner Super Admin identity, ID, and all permissions', () => {
  const ownerId = '8f3c6f2e-1111-4444-8888-abcdef123456';
  const result = buildSupabaseUserProfile({
    supaUser: {
      id: ownerId,
      email: 'HoussemMhr213@gmail.com',
      user_metadata: { role: 'donor', full_name: 'Houssem' },
    },
    profileRow: {
      role: 'donor',
      full_name: 'Platform Owner',
      account_status: 'active',
      preferred_locale: 'ar',
    },
    adminRoleRow: null,
  });

  assert.ok(result.profile);
  assert.equal(result.profile.id, ownerId);
  assert.equal(result.profile.email, INITIAL_SUPER_ADMIN_EMAIL);
  assert.equal(result.profile.role, 'super_admin');
  assert.equal(result.profile.isPlatformOwner, true);
  assert.equal(result.profile.adminPermissions?.length, ALL_ADMIN_PERMISSIONS.length);
  assert.equal(result.profile.accountStatus, 'active');
});

test('buildSupabaseUserProfile preserves delegated admin and moderator permissions and blocks deactivated admins', () => {
  const adminId = '2a7e4b10-2222-4444-9999-abcdef654321';
  const delegated = buildSupabaseUserProfile({
    supaUser: {
      id: adminId,
      email: 'ops-admin@sadaqati.dz',
    },
    profileRow: { role: 'donor', full_name: 'Ops Admin', preferred_locale: 'fr' },
    adminRoleRow: {
      admin_role: 'admin',
      permissions: ['manage_campaigns', 'verify_documents', 'manage_admins'],
      is_active: true,
    },
  });

  assert.ok(delegated.profile);
  assert.equal(delegated.profile.id, adminId);
  assert.equal(delegated.profile.role, 'admin');
  assert.equal(delegated.profile.isPlatformOwner, false);
  assert.deepEqual(delegated.profile.adminPermissions, ['manage_campaigns', 'verify_documents']);

  const deactivated = buildSupabaseUserProfile({
    supaUser: { id: adminId, email: 'ops-admin@sadaqati.dz' },
    profileRow: { role: 'admin' },
    adminRoleRow: { admin_role: 'admin', is_active: false },
  });
  assert.equal(deactivated.profile, null);
  assert.ok(deactivated.blockedError?.includes('deactivated'));

  // Non-owner cannot claim super_admin via profile row
  const spoofed = buildSupabaseUserProfile({
    supaUser: { id: '33333333-3333-4333-8333-333333333333', email: 'rogue@example.com' },
    profileRow: { role: 'super_admin' },
    adminRoleRow: null,
  });
  assert.equal(spoofed.profile?.role, 'donor');
  assert.equal(spoofed.profile?.isPlatformOwner, false);
});

test('buildSupabaseUserProfile falls back to trusted app_metadata when admin_roles table row is unavailable', () => {
  const modId = '44444444-4444-4444-8444-444444444444';
  const res = buildSupabaseUserProfile({
    supaUser: {
      id: modId,
      email: 'houssemmaamar65@gmail.com',
      app_metadata: {
        admin_role: 'moderator',
        admin_permissions: ['review_requests', 'verify_documents', 'manage_admins'],
        admin_active: true,
      },
    },
    profileRow: { role: 'donor', full_name: 'Houssem Mod' },
    adminRoleRow: null,
  });

  assert.ok(res.profile);
  assert.equal(res.profile.role, 'moderator');
  assert.deepEqual(res.profile.adminPermissions, ['review_requests', 'verify_documents']);

  const deactivated = buildSupabaseUserProfile({
    supaUser: {
      id: modId,
      email: 'houssemmaamar65@gmail.com',
      app_metadata: {
        admin_role: 'moderator',
        admin_active: false,
      },
    },
    profileRow: { role: 'donor' },
    adminRoleRow: null,
  });

  assert.equal(deactivated.profile, null);
  assert.ok(deactivated.blockedError?.includes('deactivated'));
});
