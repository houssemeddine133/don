// Supabase Edge Function: admin-management
// Handles sensitive administrator invitations, role updates, activation/deactivation,
// removal, and invitation acceptance using service_role strictly on the server.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const PLATFORM_OWNER_EMAIL = (Deno.env.get('PLATFORM_OWNER_EMAIL') || 'houssemmaamar65@gmail.com')
  .trim()
  .toLowerCase();

const ASSIGNABLE_ADMIN_PERMISSIONS = new Set([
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
]);

const MODERATOR_PERMISSIONS = new Set([
  'review_requests',
  'verify_documents',
  'report_suspicious_activity',
  'manage_feedback',
  'view_statistics',
]);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sanitizePermissions(role: 'admin' | 'moderator', requested: unknown): string[] {
  const allowed = role === 'moderator' ? MODERATOR_PERMISSIONS : ASSIGNABLE_ADMIN_PERMISSIONS;
  if (!Array.isArray(requested)) return Array.from(allowed);
  const filtered = requested.filter((p): p is string => typeof p === 'string' && allowed.has(p));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : Array.from(allowed);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Supabase Edge Function is missing server credentials.' }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }
  const jwt = authHeader.slice('Bearer '.length).trim();

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(jwt);
  if (userErr || !userData.user) {
    return jsonResponse({ error: 'Invalid or expired authentication token.' }, 401);
  }

  const callerUser = userData.user;
  const callerEmail = (callerUser.email || '').trim().toLowerCase();
  const url = new URL(req.url);
  const action = url.searchParams.get('action') || '';

  // Accept invitation requires ONLY matching authenticated invitee email + valid single-use token
  if (req.method === 'POST' && action === 'accept-invite') {
    const body = await req.json().catch(() => ({}));
    const rawToken = String(body?.token || '').trim();
    if (!rawToken) {
      return jsonResponse({ error: 'Invitation token is required.' }, 400);
    }

    const tokenHash = await sha256Hex(rawToken);
    const { data: invite, error: invErr } = await supabaseAdmin
      .from('admin_invitations')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (invErr || !invite) {
      return jsonResponse({ error: 'Invitation not found or invalid.' }, 404);
    }
    if (invite.status !== 'pending') {
      return jsonResponse({ error: `Invitation is already ${invite.status}.` }, 409);
    }
    if (new Date(invite.expires_at).getTime() < Date.now()) {
      await supabaseAdmin.from('admin_invitations').update({ status: 'expired' }).eq('id', invite.id);
      return jsonResponse({ error: 'Invitation has expired.' }, 410);
    }
    if (String(invite.email).trim().toLowerCase() !== callerEmail) {
      return jsonResponse({ error: 'Signed-in account email does not match this invitation.' }, 403);
    }

    const assignedRole = invite.assigned_role === 'moderator' ? 'moderator' : 'admin';
    const permissions = sanitizePermissions(assignedRole, invite.permissions);

    await supabaseAdmin
      .from('admin_invitations')
      .update({ status: 'accepted', accepted_at: new Date().toISOString() })
      .eq('id', invite.id);

    await supabaseAdmin.from('admin_roles').upsert(
      {
        user_id: callerUser.id,
        email: callerEmail,
        full_name: String(invite.full_name || callerUser.user_metadata?.full_name || callerEmail),
        admin_role: assignedRole,
        permissions,
        is_active: true,
        is_platform_owner: false,
        invited_by: invite.invited_by_email,
        last_activity_at: new Date().toISOString(),
      },
      { onConflict: 'email' }
    );

    await supabaseAdmin
      .from('profiles')
      .update({ role: assignedRole, organizer_approved: true, account_status: 'active' })
      .eq('id', callerUser.id);

    await supabaseAdmin.from('audit_logs').insert({
      actor_id: callerUser.id,
      action: 'ADMIN_INVITE_ACCEPTED',
      entity_type: 'admin_role',
      metadata: { email: callerEmail, role: assignedRole },
    });

    return jsonResponse({ ok: true, role: assignedRole, permissions });
  }

  // All remaining endpoints require strict Platform Owner / Super Admin verification
  const { data: callerRoleRow } = await supabaseAdmin
    .from('admin_roles')
    .select('*')
    .or(`user_id.eq.${callerUser.id},email.eq.${callerEmail}`)
    .maybeSingle();

  const isVerifiedSuperAdmin =
    callerEmail === PLATFORM_OWNER_EMAIL &&
    callerRoleRow?.admin_role === 'super_admin' &&
    callerRoleRow?.is_active === true &&
    callerRoleRow?.is_platform_owner === true;

  if (!isVerifiedSuperAdmin) {
    return jsonResponse(
      { error: 'Forbidden: Only the Platform Owner (Super Administrator) can manage administrators.' },
      403
    );
  }

  if (req.method === 'GET' && action === 'list') {
    const [{ data: admins }, { data: invitations }] = await Promise.all([
      supabaseAdmin.from('admin_roles').select('*').order('added_at', { ascending: false }),
      supabaseAdmin.from('admin_invitations').select('*').order('created_at', { ascending: false }),
    ]);
    return jsonResponse({ admins: admins || [], invitations: invitations || [] });
  }

  if (req.method === 'POST' && action === 'invite') {
    const body = await req.json().catch(() => ({}));
    const email = String(body?.email || '').trim().toLowerCase();
    const fullName = String(body?.fullName || email.split('@')[0] || 'Administrator').trim();
    const assignedRole = String(body?.assignedRole || 'admin');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return jsonResponse({ error: 'Valid administrator email is required.' }, 400);
    }
    if (assignedRole !== 'admin' && assignedRole !== 'moderator') {
      return jsonResponse({ error: 'Invited administrators may only receive admin or moderator roles.' }, 403);
    }
    if (email === PLATFORM_OWNER_EMAIL) {
      return jsonResponse({ error: 'Cannot re-invite the Platform Owner account.' }, 400);
    }

    const permissions = sanitizePermissions(assignedRole, body?.permissions);
    const rawToken = crypto.randomUUID() + '-' + crypto.randomUUID();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: invitation, error: insertErr } = await supabaseAdmin
      .from('admin_invitations')
      .insert({
        email,
        full_name: fullName,
        assigned_role: assignedRole,
        permissions,
        token_hash: tokenHash,
        status: 'pending',
        invited_by_user_id: callerUser.id,
        invited_by_email: callerEmail,
        expires_at: expiresAt,
      })
      .select('*')
      .single();

    if (insertErr) {
      return jsonResponse({ error: insertErr.message }, 500);
    }

    await supabaseAdmin.from('audit_logs').insert({
      actor_id: callerUser.id,
      action: 'ADMIN_INVITATION_SENT',
      entity_type: 'admin_invitation',
      metadata: { targetEmail: email, assignedRole, permissions },
    });

    return jsonResponse({ invitation, inviteToken: rawToken }, 201);
  }

  if (req.method === 'PATCH' && action === 'update-admin') {
    const body = await req.json().catch(() => ({}));
    const targetId = String(body?.id || '').trim();
    if (!targetId) {
      return jsonResponse({ error: 'Target administrator ID is required.' }, 400);
    }

    const { data: targetRow } = await supabaseAdmin
      .from('admin_roles')
      .select('*')
      .eq('id', targetId)
      .maybeSingle();

    if (!targetRow) {
      return jsonResponse({ error: 'Administrator record not found.' }, 404);
    }
    if (
      targetRow.is_platform_owner ||
      targetRow.admin_role === 'super_admin' ||
      String(targetRow.email).toLowerCase() === PLATFORM_OWNER_EMAIL ||
      String(targetRow.email).toLowerCase() === callerEmail
    ) {
      return jsonResponse(
        { error: 'The Platform Owner / Super Admin cannot be modified, demoted, or deactivated.' },
        403
      );
    }

    const nextRole =
      body.adminRole !== undefined ? String(body.adminRole) : String(targetRow.admin_role);
    if (nextRole !== 'admin' && nextRole !== 'moderator') {
      return jsonResponse({ error: 'Super Admin role cannot be assigned or transferred.' }, 403);
    }

    const nextPermissions =
      body.permissions !== undefined
        ? sanitizePermissions(nextRole, body.permissions)
        : sanitizePermissions(nextRole, targetRow.permissions);
    const nextActive = body.isActive !== undefined ? Boolean(body.isActive) : Boolean(targetRow.is_active);

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('admin_roles')
      .update({
        admin_role: nextRole,
        permissions: nextPermissions,
        is_active: nextActive,
      })
      .eq('id', targetId)
      .select('*')
      .single();

    if (updErr) {
      return jsonResponse({ error: updErr.message }, 500);
    }

    if (targetRow.user_id) {
      await supabaseAdmin
        .from('profiles')
        .update({
          role: nextActive ? nextRole : 'donor',
          account_status: nextActive ? 'active' : 'suspended',
        })
        .eq('id', targetRow.user_id);
    }

    await supabaseAdmin.from('audit_logs').insert({
      actor_id: callerUser.id,
      action: 'ADMIN_ROLE_UPDATED',
      entity_type: 'admin_role',
      metadata: { targetEmail: targetRow.email, nextRole, nextActive, nextPermissions },
    });

    return jsonResponse({ admin: updated });
  }

  if (req.method === 'DELETE' && action === 'remove-admin') {
    const targetId = url.searchParams.get('id') || '';
    const { data: targetRow } = await supabaseAdmin
      .from('admin_roles')
      .select('*')
      .eq('id', targetId)
      .maybeSingle();

    if (!targetRow) {
      return jsonResponse({ error: 'Administrator record not found.' }, 404);
    }
    if (
      targetRow.is_platform_owner ||
      targetRow.admin_role === 'super_admin' ||
      String(targetRow.email).toLowerCase() === PLATFORM_OWNER_EMAIL ||
      String(targetRow.email).toLowerCase() === callerEmail
    ) {
      return jsonResponse(
        { error: 'The Platform Owner / Super Admin cannot be removed.' },
        403
      );
    }

    await supabaseAdmin.from('admin_roles').delete().eq('id', targetId);
    if (targetRow.user_id) {
      await supabaseAdmin.from('profiles').update({ role: 'donor' }).eq('id', targetRow.user_id);
    }

    await supabaseAdmin.from('audit_logs').insert({
      actor_id: callerUser.id,
      action: 'ADMIN_REMOVED',
      entity_type: 'admin_role',
      metadata: { targetEmail: targetRow.email },
    });

    return jsonResponse({ ok: true, id: targetId });
  }

  return jsonResponse({ error: 'Unsupported action or method.' }, 400);
});
