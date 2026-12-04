-- ZAKAT & SOLIDARITY — Phase 1 Initial Schema Migration
-- Targets Supabase PostgreSQL with Row Level Security (RLS)

create extension if not exists "pgcrypto";

-- 1. Domain Enums
do $$ begin
  create type public.user_role as enum ('donor', 'beneficiary', 'admin');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.case_category as enum (
    'medical',
    'education',
    'food_relief',
    'housing',
    'orphan_care'
  );
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.case_status as enum (
    'draft',
    'pending_review',
    'verified',
    'funded',
    'closed'
  );
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.pledge_type as enum ('zakat', 'sadaqah');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.pledge_status as enum ('recorded', 'verified_settlement', 'cancelled');
exception
  when duplicate_object then null;
end $$;

-- 2. User Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'donor',
  full_name text not null,
  wilaya text,
  preferred_locale text not null default 'en' check (preferred_locale in ('en', 'fr', 'ar')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Public Anonymized Beneficiary Cases (NO private PII allowed here)
create table if not exists public.beneficiary_cases (
  id uuid primary key default gen_random_uuid(),
  public_code text not null unique,
  category public.case_category not null,
  wilaya text not null,
  title_en text not null,
  title_fr text not null,
  title_ar text not null,
  summary_en text not null,
  summary_fr text not null,
  summary_ar text not null,
  target_amount_dzd numeric(14, 2) not null check (target_amount_dzd > 0),
  pledged_amount_dzd numeric(14, 2) not null default 0 check (pledged_amount_dzd >= 0),
  household_dependents integer not null default 1 check (household_dependents >= 1),
  status public.case_status not null default 'pending_review',
  is_featured boolean not null default false,
  verified_by uuid references public.profiles (id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Private Beneficiary Intake & Verification Records (strictly restricted)
create table if not exists public.assistance_requests (
  id uuid primary key default gen_random_uuid(),
  beneficiary_user_id uuid references public.profiles (id) on delete set null,
  reference_ticket text not null unique,
  category public.case_category not null,
  wilaya text not null,
  requested_amount_dzd numeric(14, 2) not null check (requested_amount_dzd > 0),
  household_size integer not null check (household_size >= 1),
  situation_summary text not null,
  private_contact_email text not null,
  private_contact_phone text not null,
  status public.case_status not null default 'pending_review',
  linked_case_id uuid references public.beneficiary_cases (id) on delete set null,
  reviewer_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Donation Pledges (Phase 1 records pledges without live payment processing)
create table if not exists public.donation_pledges (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.profiles (id) on delete cascade,
  case_id uuid not null references public.beneficiary_cases (id) on delete restrict,
  amount_dzd numeric(14, 2) not null check (amount_dzd > 0),
  pledge_kind public.pledge_type not null default 'zakat',
  status public.pledge_status not null default 'recorded',
  created_at timestamptz not null default now()
);

-- 6. Administrative Audit Logs
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Helper: check if current authenticated user is an admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Enable Row Level Security on all tables
alter table public.profiles enable row level security;
alter table public.beneficiary_cases enable row level security;
alter table public.assistance_requests enable row level security;
alter table public.donation_pledges enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles Policies
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Users can update own non-role fields"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Public Beneficiary Cases Policies (only verified/funded cases readable publicly)
create policy "Public can read verified anonymized cases"
  on public.beneficiary_cases for select
  using (status in ('verified', 'funded') or public.is_admin());

create policy "Only admins can insert or modify public cases"
  on public.beneficiary_cases for all
  using (public.is_admin())
  with check (public.is_admin());

-- Private Assistance Requests Policies (strictly private to requester + admin)
create policy "Beneficiaries can read own assistance requests"
  on public.assistance_requests for select
  using (auth.uid() = beneficiary_user_id or public.is_admin());

create policy "Authenticated beneficiaries or intake endpoint can submit requests"
  on public.assistance_requests for insert
  with check (auth.uid() = beneficiary_user_id or beneficiary_user_id is null);

create policy "Only admins can review and update assistance requests"
  on public.assistance_requests for update
  using (public.is_admin())
  with check (public.is_admin());

-- Donation Pledges Policies
create policy "Donors can view own pledges"
  on public.donation_pledges for select
  using (auth.uid() = donor_id or public.is_admin());

create policy "Donors can record own pledges"
  on public.donation_pledges for insert
  with check (auth.uid() = donor_id);

-- Audit Logs Policies
create policy "Only admins can read audit logs"
  on public.audit_logs for select
  using (public.is_admin());
