-- Sadaqati (صدقتي) Vercel Production Profile Sync & Pledge Integrity Migration
-- Ensures every authenticated Supabase user gets a matching public.profiles row
-- even when signing up directly via client-side Supabase Auth, preventing FK errors on donation_pledges.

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

  if lower(coalesce(new.email, '')) = 'houssemmaamar65@gmail.com' then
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

drop trigger if exists trg_handle_new_user_profile on auth.users;
create trigger trg_handle_new_user_profile
  after insert on auth.users
  for each row execute function public.handle_new_user_profile();

-- Backfill profiles for any existing auth.users rows missing a profile
insert into public.profiles (id, role, full_name, preferred_locale, organizer_approved, account_status)
select
  u.id,
  case
    when lower(coalesce(u.email, '')) = 'houssemmaamar65@gmail.com' then 'super_admin'::public.user_role
    else 'donor'::public.user_role
  end,
  coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(u.email, 'member'), '@', 1)),
  'ar',
  true,
  'active'
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
)
on conflict (id) do nothing;

-- Allow authenticated users to insert their own non-privileged profile row if missing
drop policy if exists "Users can insert own non-privileged profile" on public.profiles;
create policy "Users can insert own non-privileged profile"
  on public.profiles
  for insert
  to authenticated
  with check (
    auth.uid() = id
    and role in ('donor', 'beneficiary', 'organizer')
  );

create index if not exists idx_donation_pledges_case_code
  on public.donation_pledges (case_code, created_at desc);
