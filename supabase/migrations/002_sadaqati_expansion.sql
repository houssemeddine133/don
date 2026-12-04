-- Sadaqati (صدقتي) Phase 2 Expansion Migration
-- Adds organizer role, extended charitable categories, campaign transparency updates,
-- fraud reporting, notifications, support tickets, and Algeria payment metadata.

do $$ begin
  alter type public.user_role add value if not exists 'organizer';
exception when duplicate_object then null;
end $$;

do $$ begin
  alter type public.case_category add value if not exists 'poor_families';
  alter type public.case_category add value if not exists 'emergency';
  alter type public.case_category add value if not exists 'mosque_community';
  alter type public.case_category add value if not exists 'general_sadaqah';
exception when duplicate_object then null;
end $$;

alter table public.profiles
  add column if not exists country text default 'Algeria',
  add column if not exists phone text,
  add column if not exists bio text,
  add column if not exists organizer_approved boolean not null default false,
  add column if not exists account_status text not null default 'active';

alter table public.beneficiary_cases
  add column if not exists organizer_id uuid references public.profiles(id) on delete set null,
  add column if not exists country text not null default 'Algeria',
  add column if not exists urgency text not null default 'normal' check (urgency in ('normal', 'urgent', 'emergency')),
  add column if not exists donation_type text not null default 'both' check (donation_type in ('zakat', 'sadaqah', 'both')),
  add column if not exists beneficiaries_helped integer not null default 1,
  add column if not exists auto_check_score integer not null default 100,
  add column if not exists verification_notes text;

alter table public.donation_pledges
  add column if not exists receipt_number text unique,
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists donor_display_name text,
  add column if not exists payment_method text not null default 'pledge_intent',
  add column if not exists payment_status text not null default 'pledge_recorded',
  add column if not exists gateway_reference text,
  add column if not exists message text;

create table if not exists public.campaign_updates (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.beneficiary_cases(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  title text not null,
  body text not null,
  amount_spent_dzd numeric(14, 2) not null default 0,
  document_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.fraud_reports (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.beneficiary_cases(id) on delete cascade,
  reporter_id uuid references public.profiles(id) on delete set null,
  reason text not null,
  details text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null default 'info',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
