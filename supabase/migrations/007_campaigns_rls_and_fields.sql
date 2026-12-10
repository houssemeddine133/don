-- Sadaqati (صدقتي) Campaign Columns & Public RLS Alignment Migration
-- Ensures all active campaign lifecycle statuses are readable by visitors via RLS,
-- adds image_url & organizer_name columns to beneficiary_cases,
-- and exposes campaign_updates for active campaigns cleanly.

alter table public.beneficiary_cases
  add column if not exists organizer_name text,
  add column if not exists image_url text;

-- Update RLS policy on beneficiary_cases so visitors can read every active campaign status
drop policy if exists "Public can read verified anonymized cases" on public.beneficiary_cases;
drop policy if exists "Public can read active anonymized cases" on public.beneficiary_cases;
create policy "Public can read active anonymized cases"
  on public.beneficiary_cases
  for select
  using (
    status in ('verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed')
    or auth.uid() = organizer_id
    or public.is_staff()
  );

drop policy if exists "Only admins can insert or modify public cases" on public.beneficiary_cases;
drop policy if exists "Authorized staff manage public cases" on public.beneficiary_cases;
create policy "Authorized staff manage public cases"
  on public.beneficiary_cases
  for all
  to authenticated
  using (public.has_admin_permission('manage_campaigns'))
  with check (public.has_admin_permission('manage_campaigns'));

drop policy if exists "Approved organizers submit pending campaigns" on public.beneficiary_cases;
create policy "Approved organizers submit pending campaigns"
  on public.beneficiary_cases
  for insert
  to authenticated
  with check (
    auth.uid() = organizer_id
    and status = 'pending_review'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'organizer'
        and p.organizer_approved = true
    )
  );

-- Enable RLS and public read policy for campaign_updates on active campaigns
alter table public.campaign_updates enable row level security;

drop policy if exists "Public can read updates for active campaigns" on public.campaign_updates;
create policy "Public can read updates for active campaigns"
  on public.campaign_updates
  for select
  using (
    exists (
      select 1 from public.beneficiary_cases c
      where c.id = campaign_id
        and c.status in ('verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed')
    )
    or public.is_staff()
  );
