-- Sadaqati (صدقتي) Redesign Upgrade:
-- Adds 'housing' category, expanded beneficiary request lifecycle statuses,
-- strictly private beneficiary banking/CCP fields, and beneficiary_transfers (payouts) ledger with RLS.

do $$
begin
  alter type public.case_category add value if not exists 'housing';
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter type public.case_status add value if not exists 'approved';
  alter type public.case_status add value if not exists 'fundraising';
  alter type public.case_status add value if not exists 'goal_reached';
  alter type public.case_status add value if not exists 'transfer_completed';
exception
  when duplicate_object then null;
end $$;

-- Track verified donor count publicly (strictly anonymous count, never PII)
alter table public.beneficiary_cases
  add column if not exists donors_count integer not null default 0;

-- Strictly private beneficiary intake fields (never exposed to public/donors)
alter table public.assistance_requests
  add column if not exists applicant_full_name text,
  add column if not exists payout_method text check (payout_method in ('ccp', 'bank_rib')),
  add column if not exists payout_account_holder text,
  add column if not exists payout_account_number text,
  add column if not exists payout_bank_name text,
  add column if not exists document_filename text,
  add column if not exists linked_case_id uuid references public.beneficiary_cases(id) on delete set null;

-- Direct Beneficiary Transfers (Payouts) table
create table if not exists public.beneficiary_transfers (
  id uuid primary key default gen_random_uuid(),
  reference_code text unique not null,
  request_id uuid references public.assistance_requests(id) on delete set null,
  campaign_id uuid references public.beneficiary_cases(id) on delete set null,
  beneficiary_user_id uuid references auth.users(id) on delete set null,
  beneficiary_display_label text not null,
  payout_method text not null check (payout_method in ('ccp', 'bank_rib')),
  masked_destination text not null,
  amount_dzd numeric(14, 2) not null check (amount_dzd >= 500),
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  is_demo boolean not null default true,
  provider_name text not null default 'Algérie Poste CCP / Bank Transfer (DEMO MODE)',
  receipt_reference text unique not null,
  admin_notes text,
  initiated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_beneficiary_transfers_status
  on public.beneficiary_transfers(status, created_at desc);

create index if not exists idx_beneficiary_transfers_beneficiary
  on public.beneficiary_transfers(beneficiary_user_id, created_at desc);

alter table public.beneficiary_transfers enable row level security;

drop policy if exists "Admin manages all beneficiary transfers" on public.beneficiary_transfers;
create policy "Admin manages all beneficiary transfers"
  on public.beneficiary_transfers
  for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Beneficiary views own masked transfers" on public.beneficiary_transfers;
create policy "Beneficiary views own masked transfers"
  on public.beneficiary_transfers
  for select
  using (auth.uid() = beneficiary_user_id);
