-- Sadaqati (صدقتي) Demo Payment Mode Migration (University Demonstration Project)
-- Adds demo payment metadata to donation_pledges without storing any sensitive card data.

alter table public.donation_pledges
  add column if not exists is_demo boolean not null default false,
  add column if not exists payment_mode text not null default 'pledge' check (payment_mode in ('demo', 'live', 'pledge')),
  add column if not exists demo_test_profile text,
  add column if not exists case_code text;

-- Ensure beneficiary_cases allows public read and service/admin updates cleanly
create index if not exists idx_donation_pledges_donor_created
  on public.donation_pledges (donor_id, created_at desc);

create index if not exists idx_donation_pledges_case_created
  on public.donation_pledges (case_id, created_at desc);
