import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ADMIN_PERMISSIONS,
  INITIAL_SUPER_ADMIN_EMAIL,
  hasAdminPermission,
  isStaffRole,
  resolveEffectivePermissions,
  sanitizePermissionsForRole,
  validateAdminMutationGuard,
} from './admin-rbac';

test('INITIAL_SUPER_ADMIN_EMAIL is locked to the platform owner email', () => {
  assert.equal(INITIAL_SUPER_ADMIN_EMAIL, 'houssemmaamar65@gmail.com');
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
    actorEmail: 'houssemmaamar65@gmail.com',
    actorRole: 'super_admin',
    targetEmail: 'houssemmaamar65@gmail.com',
    targetIsPlatformOwner: true,
    targetCurrentRole: 'super_admin',
  });
  assert.equal(selfMutate.allowed, false);

  // Cannot transfer or assign super_admin via dashboard
  const transferSuper = validateAdminMutationGuard({
    actorEmail: 'houssemmaamar65@gmail.com',
    actorRole: 'super_admin',
    targetEmail: 'admin2@sadaqati.dz',
    targetIsPlatformOwner: false,
    targetCurrentRole: 'admin',
    requestedNewRole: 'super_admin',
  });
  assert.equal(transferSuper.allowed, false);

  // Valid Super Admin mutation against normal admin succeeds
  const valid = validateAdminMutationGuard({
    actorEmail: 'houssemmaamar65@gmail.com',
    actorRole: 'super_admin',
    targetEmail: 'admin2@sadaqati.dz',
    targetIsPlatformOwner: false,
    targetCurrentRole: 'admin',
    requestedNewRole: 'moderator',
  });
  assert.equal(valid.allowed, true);
});
