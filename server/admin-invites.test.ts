import test from 'node:test';
import assert from 'node:assert/strict';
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
} from './admin-invites.ts';

test('deriveServerSecret is deterministic across instances when Supabase env is configured', () => {
  const envA = { SUPABASE_SERVICE_ROLE_KEY: 'service-key-xyz' };
  const envB = { SUPABASE_SERVICE_ROLE_KEY: 'service-key-xyz' };
  assert.equal(deriveServerSecret('admin-invite', envA), deriveServerSecret('admin-invite', envB));
  assert.notEqual(deriveServerSecret('admin-invite', envA), deriveServerSecret('session', envA));
});

test('createSignedInviteToken and verifySignedInviteToken verify valid invites and reject tampering', () => {
  const secret = 'test-signing-secret-12345';
  const token = createSignedInviteToken(
    {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'HoussemMaamar65@gmail.com',
      fullName: 'Houssem Moderator',
      assignedRole: 'moderator',
      permissions: ['review_requests', 'verify_documents', 'manage_admins'],
      invitedByEmail: 'houssemmhr213@gmail.com',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      createdAt: '2026-12-17T00:00:00.000Z',
    },
    secret
  );

  assert.ok(token.startsWith('sdi1.'));

  const verified = verifySignedInviteToken(
    `https://sada9ati-h.vercel.app/accept-admin-invite?token=${token}`,
    secret
  );
  assert.ok(verified);
  assert.equal(verified.email, 'houssemmaamar65@gmail.com');
  assert.equal(verified.assignedRole, 'moderator');
  assert.equal(verified.status, 'pending');
  assert.deepEqual(verified.permissions, ['review_requests', 'verify_documents']);

  // Tampering with signature or wrong secret fails verification
  assert.equal(verifySignedInviteToken(`${token}x`, secret), null);
  assert.equal(verifySignedInviteToken(token, 'wrong-secret'), null);

  // Expired signed token reports expired status
  const expiredToken = createSignedInviteToken(
    {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'expired@example.org',
      fullName: 'Expired',
      assignedRole: 'admin',
      permissions: ['review_requests'],
      invitedByEmail: 'houssemmhr213@gmail.com',
      expiresAt: '2020-01-01T00:00:00.000Z',
      createdAt: '2020-01-01T00:00:00.000Z',
    },
    secret
  );
  const expiredVerified = verifySignedInviteToken(expiredToken, secret);
  assert.equal(expiredVerified?.status, 'expired');
});

test('normalizeInviteToken trims whitespace and extracts token from pasted full URLs', () => {
  assert.equal(normalizeInviteToken('  abc123_XYZ  '), 'abc123_XYZ');
  assert.equal(
    normalizeInviteToken('https://sada9ati-h.vercel.app/accept-admin-invite?token=abc123_XYZ'),
    'abc123_XYZ'
  );
  assert.equal(normalizeInviteToken('/accept-admin-invite?token=tok_987'), 'tok_987');
  assert.equal(normalizeInviteToken(''), '');
  assert.equal(normalizeInviteToken(null), '');
});

test('hashInviteToken produces identical SHA-256 digests for trimmed token or full URL', () => {
  assert.equal(
    hashInviteToken('mySecretToken_42'),
    hashInviteToken(' https://sada9ati-h.vercel.app/accept-admin-invite?token=mySecretToken_42 ')
  );
});

test('mapSupabaseAdminInvitationRow maps jsonb array permissions and computes expired status', () => {
  const active = mapSupabaseAdminInvitationRow({
    id: 'inv-1',
    email: 'Mod@Example.com ',
    full_name: 'Nadia Moderator',
    assigned_role: 'moderator',
    permissions: ['review_requests', 'verify_documents', 'manage_admins'],
    status: 'pending',
    invited_by_email: 'houssemmhr213@gmail.com',
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    accepted_at: null,
    created_at: '2026-12-17T00:00:00.000Z',
  });

  assert.equal(active.email, 'mod@example.com');
  assert.equal(active.status, 'pending');
  assert.deepEqual(active.permissions, ['review_requests', 'verify_documents']);

  const expired = mapSupabaseAdminInvitationRow({
    id: 'inv-2',
    email: 'old@example.com',
    full_name: 'Old Invite',
    assigned_role: 'admin',
    permissions: ['review_requests'],
    status: 'pending',
    invited_by_email: 'houssemmhr213@gmail.com',
    expires_at: '2020-01-01T00:00:00.000Z',
    created_at: '2020-01-01T00:00:00.000Z',
  });

  assert.equal(expired.status, 'expired');
});

test('mapSupabaseAdminRoleRow handles jsonb arrays and preserves super_admin permissions', () => {
  const row = mapSupabaseAdminRoleRow({
    id: 'role-1',
    user_id: 'uuid-1',
    email: 'Admin@Example.com',
    full_name: 'Karim Admin',
    admin_role: 'admin',
    permissions: ['review_requests', 'approve_reject_requests'],
    is_active: true,
    is_platform_owner: false,
    invited_by: 'houssemmhr213@gmail.com',
    added_at: '2026-12-17T00:00:00.000Z',
  });

  assert.equal(row.email, 'admin@example.com');
  assert.deepEqual(row.permissions, ['review_requests', 'approve_reject_requests']);
});

test('mergeAdminInvitations and mergeAdminRoles deduplicate preferring remote records', () => {
  const mergedInvites = mergeAdminInvitations(
    [
      {
        id: 'inv-1',
        email: 'a@example.com',
        fullName: 'A',
        assignedRole: 'admin',
        permissions: ['review_requests'],
        status: 'accepted',
        invitedByEmail: 'owner@example.com',
        expiresAt: '2026-12-24T00:00:00.000Z',
        acceptedAt: '2026-12-17T01:00:00.000Z',
        createdAt: '2026-12-17T00:00:00.000Z',
      },
    ],
    [
      {
        id: 'inv-1',
        email: 'a@example.com',
        fullName: 'A',
        assignedRole: 'admin',
        permissions: ['review_requests'],
        status: 'pending',
        invitedByEmail: 'owner@example.com',
        expiresAt: '2026-12-24T00:00:00.000Z',
        acceptedAt: null,
        createdAt: '2026-12-17T00:00:00.000Z',
      },
    ]
  );

  assert.equal(mergedInvites.length, 1);
  assert.equal(mergedInvites[0].status, 'accepted');

  const mergedRoles = mergeAdminRoles(
    [
      {
        id: 'r-2',
        userId: 'u-2',
        email: 'b@example.com',
        fullName: 'B',
        adminRole: 'moderator',
        permissions: ['review_requests'],
        isActive: true,
        isPlatformOwner: false,
        invitedBy: 'houssemmhr213@gmail.com',
        addedAt: '2026-12-17T02:00:00.000Z',
        lastActivityAt: null,
      },
    ],
    [
      {
        id: 'r-owner',
        userId: null,
        email: 'houssemmhr213@gmail.com',
        fullName: 'Owner',
        adminRole: 'super_admin',
        permissions: ['manage_admins'],
        isActive: true,
        isPlatformOwner: true,
        invitedBy: 'system_bootstrap',
        addedAt: '2026-12-01T00:00:00.000Z',
        lastActivityAt: null,
      },
    ]
  );

  assert.equal(mergedRoles.length, 2);
  assert.equal(mergedRoles[0].isPlatformOwner, true);
});

test('isSupabaseDuplicateUserError identifies duplicate Auth email errors', () => {
  assert.equal(
    isSupabaseDuplicateUserError({
      code: 'email_exists',
      message: 'A user with this email address has already been registered',
    }),
    true
  );
  assert.equal(
    isSupabaseDuplicateUserError({
      message: 'User already registered',
    }),
    true
  );
  assert.equal(
    isSupabaseDuplicateUserError({
      message: 'Password should be at least 6 characters.',
    }),
    false
  );
});
