-- Sadaqati (صدقتي) Platform Owner Email Transfer Migration
-- Transfers sole Super Administrator / Platform Owner designation
-- from houssemmaamar65@gmail.com to houssemmhr213@gmail.com safely and idempotently.

-- 1. Temporarily drop the Super Admin row-protection trigger so the migration can cleanly
-- remove/demote the previous bootstrap entry before restoring trigger protection.
drop trigger if exists trg_protect_super_admin_row on public.admin_roles;

-- 2. Revoke previous bootstrap Super Admin designation
delete from public.admin_roles
where lower(email) = 'houssemmaamar65@gmail.com'
  and invited_by = 'system_bootstrap';

update public.admin_roles
set admin_role = 'admin',
    is_platform_owner = false
where lower(email) <> 'houssemmhr213@gmail.com'
  and (admin_role = 'super_admin' or is_platform_owner = true);

update public.profiles p
set role = 'donor'
from auth.users u
where p.id = u.id
  and lower(u.email) <> 'houssemmhr213@gmail.com'
  and p.role = 'super_admin';

-- 3. Seed or promote the new Platform Owner (houssemmhr213@gmail.com)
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
  'houssemmhr213@gmail.com',
  coalesce(u.raw_user_meta_data->>'full_name', 'Platform Owner'),
  'super_admin',
  '["manage_admins","manage_platform_settings","review_requests","approve_reject_requests","verify_documents","manage_campaigns","manage_beneficiaries","manage_donations_transactions","manage_users","report_suspicious_activity","manage_feedback","view_statistics"]'::jsonb,
  true,
  true,
  'system_bootstrap'
from auth.users u
where lower(u.email) = 'houssemmhr213@gmail.com'
on conflict (email) do update
set user_id = excluded.user_id,
    admin_role = 'super_admin',
    permissions = '["manage_admins","manage_platform_settings","review_requests","approve_reject_requests","verify_documents","manage_campaigns","manage_beneficiaries","manage_donations_transactions","manage_users","report_suspicious_activity","manage_feedback","view_statistics"]'::jsonb,
    is_active = true,
    is_platform_owner = true,
    invited_by = 'system_bootstrap';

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
  'houssemmhr213@gmail.com',
  'Platform Owner (Super Admin)',
  'super_admin',
  '["manage_admins","manage_platform_settings","review_requests","approve_reject_requests","verify_documents","manage_campaigns","manage_beneficiaries","manage_donations_transactions","manage_users","report_suspicious_activity","manage_feedback","view_statistics"]'::jsonb,
  true,
  true,
  'system_bootstrap'
)
on conflict (email) do nothing;

update public.profiles p
set role = 'super_admin',
    organizer_approved = true,
    account_status = 'active'
from auth.users u
where p.id = u.id
  and lower(u.email) = 'houssemmhr213@gmail.com';

-- 4. Update all database functions & triggers to recognize houssemmhr213@gmail.com
create or replace function public.bootstrap_platform_owner_on_auth()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(coalesce(new.email, '')) = 'houssemmhr213@gmail.com' then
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
      'houssemmhr213@gmail.com',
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
      and lower(u.email) = 'houssemmhr213@gmail.com'
  );
$$;

create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  safe_role public.user_role;
  safe_locale text;
begin
  requested_role := coalesce(new.raw_user_meta_data->>'role', 'donor');
  if requested_role in ('donor', 'beneficiary', 'organizer') then
    safe_role := requested_role::public.user_role;
  else
    safe_role := 'donor'::public.user_role;
  end if;

  if lower(coalesce(new.email, '')) = 'houssemmhr213@gmail.com' then
    safe_role := 'super_admin'::public.user_role;
  end if;

  safe_locale := coalesce(new.raw_user_meta_data->>'preferred_locale', 'ar');
  if safe_locale not in ('en', 'fr', 'ar') then
    safe_locale := 'ar';
  end if;

  insert into public.profiles (
    id,
    role,
    full_name,
    wilaya,
    country,
    preferred_locale,
    organizer_approved,
    account_status
  )
  values (
    new.id,
    safe_role,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(new.email, 'member'), '@', 1)),
    nullif(trim(coalesce(new.raw_user_meta_data->>'wilaya', '')), ''),
    coalesce(nullif(trim(new.raw_user_meta_data->>'country'), ''), 'Algeria'),
    safe_locale,
    safe_role <> 'organizer',
    'active'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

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
    if new.admin_role = 'super_admin' and lower(new.email) <> 'houssemmhr213@gmail.com' then
      raise exception 'Only the designated Platform Owner may hold the initial Super Administrator role.';
    end if;
  end if;

  return new;
end;
$$;

-- 5. Re-enable Super Admin row-protection trigger
create trigger trg_protect_super_admin_row
  before insert or update or delete on public.admin_roles
  for each row execute function public.protect_super_admin_row();
