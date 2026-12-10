-- Sadaqati (صدقتي) Super Administrator & Role-Based Access Control (RBAC) Migration
-- Enforces single Platform Owner (houssemmaamar65@gmail.com) as sole initial Super Admin,
-- adds admin_roles and admin_invitations tables, updates RLS helper functions,
-- and prevents privilege escalation, role self-modification, or Super Admin removal/demotion.

do $$ begin
  alter type public.user_role add value if not exists 'super_admin';
  alter type public.user_role add value if not exists 'moderator';
exception when duplicate_object then null;
end $$;

-- 1. Administrator Roles & Permissions Registry
create table if not exists public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default 'Administrator',
  admin_role text not null check (admin_role in ('super_admin', 'admin', 'moderator')),
  permissions jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  is_platform_owner boolean not null default false,
  invited_by text,
  added_at timestamptz not null default now(),
  last_activity_at timestamptz
);

create index if not exists idx_admin_roles_email on public.admin_roles(lower(email));
create index if not exists idx_admin_roles_active on public.admin_roles(is_active, admin_role);

-- 2. Administrator Invitations (single-use cryptographic token hash, must be accepted & authenticated)
create table if not exists public.admin_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null default 'Invited Administrator',
  assigned_role text not null check (assigned_role in ('admin', 'moderator')),
  permissions jsonb not null default '[]'::jsonb,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by_user_id uuid references auth.users(id) on delete set null,
  invited_by_email text not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_invitations_email_status
  on public.admin_invitations(lower(email), status, created_at desc);

-- 3. Trusted Server-Side Platform Owner Bootstrap
-- Seeds ONLY houssemmaamar65@gmail.com as the initial Platform Owner & Super Admin
insert into public.admin_roles (
  user_id,
  email,
  full_name,
  admin_role,
  permissions,
  is_active,
  is_platform_owner,
  invited_by
)
select
  u.id,
  'houssemmaamar65@gmail.com',
  coalesce(u.raw_user_meta_data->>'full_name', 'Platform Owner'),
  'super_admin',
  '["manage_admins","manage_platform_settings","review_requests","approve_reject_requests","verify_documents","manage_campaigns","manage_beneficiaries","manage_donations_transactions","manage_users","report_suspicious_activity","manage_feedback","view_statistics"]'::jsonb,
  true,
  true,
  'system_bootstrap'
from auth.users u
where lower(u.email) = 'houssemmaamar65@gmail.com'
on conflict (email) do update
set
  user_id = excluded.user_id,
  admin_role = 'super_admin',
  is_active = true,
  is_platform_owner = true;

-- Ensure if auth.users row doesn't exist yet, the reserved owner entry still exists cleanly
insert into public.admin_roles (
  user_id,
  email,
  full_name,
  admin_role,
  permissions,
  is_active,
  is_platform_owner,
  invited_by
) values (
  null,
  'houssemmaamar65@gmail.com',
  'Platform Owner (Super Admin)',
  'super_admin',
  '["manage_admins","manage_platform_settings","review_requests","approve_reject_requests","verify_documents","manage_campaigns","manage_beneficiaries","manage_donations_transactions","manage_users","report_suspicious_activity","manage_feedback","view_statistics"]'::jsonb,
  true,
  true,
  'system_bootstrap'
)
on conflict (email) do nothing;

-- Sync profile if owner user already exists in auth.users
update public.profiles p
set role = 'super_admin',
    organizer_approved = true,
    account_status = 'active'
from auth.users u
where p.id = u.id
  and lower(u.email) = 'houssemmaamar65@gmail.com';

-- Trigger: Automatically bind verified owner auth.users signup/login to Super Admin role
create or replace function public.bootstrap_platform_owner_on_auth()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(coalesce(new.email, '')) = 'houssemmaamar65@gmail.com' then
    insert into public.profiles (id, role, full_name, preferred_locale, organizer_approved, account_status)
    values (
      new.id,
      'super_admin',
      coalesce(new.raw_user_meta_data->>'full_name', 'Platform Owner'),
      'ar',
      true,
      'active'
    )
    on conflict (id) do update
    set role = 'super_admin',
        organizer_approved = true,
        account_status = 'active';

    insert into public.admin_roles (
      user_id,
      email,
      full_name,
      admin_role,
      permissions,
      is_active,
      is_platform_owner,
      invited_by
    ) values (
      new.id,
      'houssemmaamar65@gmail.com',
      coalesce(new.raw_user_meta_data->>'full_name', 'Platform Owner'),
      'super_admin',
      '["manage_admins","manage_platform_settings","review_requests","approve_reject_requests","verify_documents","manage_campaigns","manage_beneficiaries","manage_donations_transactions","manage_users","report_suspicious_activity","manage_feedback","view_statistics"]'::jsonb,
      true,
      true,
      'system_bootstrap'
    )
    on conflict (email) do update
    set user_id = new.id,
        admin_role = 'super_admin',
        is_active = true,
        is_platform_owner = true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bootstrap_platform_owner on auth.users;
create trigger trg_bootstrap_platform_owner
  after insert on auth.users
  for each row execute function public.bootstrap_platform_owner_on_auth();

-- 4. Authorization Helper Functions (strictly server-evaluated via security definer)
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_roles ar
    join auth.users u on u.id = auth.uid()
    where (ar.user_id = auth.uid() or lower(ar.email) = lower(u.email))
      and ar.admin_role = 'super_admin'
      and ar.is_active = true
      and ar.is_platform_owner = true
      and lower(u.email) = 'houssemmaamar65@gmail.com'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin() or exists (
    select 1
    from public.admin_roles ar
    where ar.user_id = auth.uid()
      and ar.admin_role in ('super_admin', 'admin')
      and ar.is_active = true
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin() or exists (
    select 1
    from public.admin_roles ar
    where ar.user_id = auth.uid()
      and ar.admin_role in ('super_admin', 'admin', 'moderator')
      and ar.is_active = true
  );
$$;

create or replace function public.has_admin_permission(required_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin() or exists (
    select 1
    from public.admin_roles ar
    where ar.user_id = auth.uid()
      and ar.is_active = true
      and ar.permissions ? required_permission
  );
$$;

-- 5. Anti-Escalation & Owner Protection Database Triggers
create or replace function public.prevent_profile_role_self_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow trusted service_role backend operations (auth.uid() is null when running as service_role)
  if auth.uid() is not null then
    if new.role is distinct from old.role then
      if not public.is_super_admin() then
        raise exception 'Only the Super Administrator may change user roles.';
      end if;
    end if;
    if new.id = auth.uid() and new.role is distinct from old.role then
      raise exception 'Users cannot modify their own role.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;
create trigger trg_prevent_profile_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_self_escalation();

create or replace function public.protect_super_admin_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_platform_owner = true or old.admin_role = 'super_admin' then
      raise exception 'The Super Administrator / Platform Owner cannot be deleted.';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if (old.is_platform_owner = true or old.admin_role = 'super_admin') and (
      new.admin_role <> 'super_admin'
      or new.is_active = false
      or new.is_platform_owner = false
    ) then
      raise exception 'The Super Administrator / Platform Owner cannot be demoted or deactivated.';
    end if;

    if new.admin_role = 'super_admin' and old.admin_role <> 'super_admin' then
      raise exception 'Super Administrator role cannot be transferred or granted via updates.';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.admin_role = 'super_admin' and lower(new.email) <> 'houssemmaamar65@gmail.com' then
      raise exception 'Only the designated Platform Owner may hold the initial Super Administrator role.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_super_admin_row on public.admin_roles;
create trigger trg_protect_super_admin_row
  before insert or update or delete on public.admin_roles
  for each row execute function public.protect_super_admin_row();

-- 6. Strict Row Level Security (RLS) on admin_roles & admin_invitations
alter table public.admin_roles enable row level security;
alter table public.admin_invitations enable row level security;

drop policy if exists "Super admin views all admin roles" on public.admin_roles;
create policy "Super admin views all admin roles"
  on public.admin_roles for select
  to authenticated
  using (public.is_super_admin() or auth.uid() = user_id);

drop policy if exists "Only super admin inserts admin roles" on public.admin_roles;
create policy "Only super admin inserts admin roles"
  on public.admin_roles for insert
  to authenticated
  with check (public.is_super_admin() and admin_role in ('admin', 'moderator'));

drop policy if exists "Only super admin updates non-owner admin roles" on public.admin_roles;
create policy "Only super admin updates non-owner admin roles"
  on public.admin_roles for update
  to authenticated
  using (public.is_super_admin() and is_platform_owner = false and admin_role <> 'super_admin')
  with check (public.is_super_admin() and admin_role in ('admin', 'moderator') and is_platform_owner = false);

drop policy if exists "Only super admin deletes non-owner admin roles" on public.admin_roles;
create policy "Only super admin deletes non-owner admin roles"
  on public.admin_roles for delete
  to authenticated
  using (public.is_super_admin() and is_platform_owner = false and admin_role <> 'super_admin');

drop policy if exists "Only super admin manages invitations" on public.admin_invitations;
create policy "Only super admin manages invitations"
  on public.admin_invitations for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin() and assigned_role in ('admin', 'moderator'));

-- Harden profile update policy so users can never update their own role column via REST
drop policy if exists "Users can update own non-role fields" on public.profiles;
create policy "Users can update own non-role fields"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- Allow moderators to view assistance requests & fraud reports per RBAC
drop policy if exists "Staff can read assistance requests" on public.assistance_requests;
create policy "Staff can read assistance requests"
  on public.assistance_requests for select
  to authenticated
  using (
    auth.uid() = beneficiary_user_id
    or public.has_admin_permission('review_requests')
  );

drop policy if exists "Authorized admins update assistance requests" on public.assistance_requests;
create policy "Authorized admins update assistance requests"
  on public.assistance_requests for update
  to authenticated
  using (public.has_admin_permission('approve_reject_requests'))
  with check (public.has_admin_permission('approve_reject_requests'));
