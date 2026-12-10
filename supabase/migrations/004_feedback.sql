-- Sadaqati (صدقتي) Visitor Feedback Migration
-- Creates public.feedback table with strict Row Level Security (RLS)

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  name text check (name is null or char_length(trim(name)) <= 80),
  rating integer not null check (rating between 1 and 5),
  category text not null check (category in ('suggestion', 'technical_issue', 'design', 'ux')),
  message text not null check (char_length(trim(message)) between 5 and 1000),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'reviewed'))
);

create index if not exists idx_feedback_status_created_at
  on public.feedback (status, created_at desc);

alter table public.feedback enable row level security;

-- Visitors (including unauthenticated users) can submit new feedback only with safe bounded values
drop policy if exists "Anyone can submit feedback" on public.feedback;
create policy "Anyone can submit feedback"
  on public.feedback
  for insert
  to anon, authenticated
  with check (
    rating between 1 and 5
    and category in ('suggestion', 'technical_issue', 'design', 'ux')
    and status = 'pending'
    and (name is null or char_length(trim(name)) <= 80)
    and char_length(trim(message)) between 5 and 1000
  );

-- Visitors can never read, update, or delete feedback rows; only verified admins can manage feedback
drop policy if exists "Admins can view feedback" on public.feedback;
create policy "Admins can view feedback"
  on public.feedback
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update feedback status" on public.feedback;
create policy "Admins can update feedback status"
  on public.feedback
  for update
  to authenticated
  using (public.is_admin())
  with check (
    public.is_admin()
    and status in ('pending', 'reviewed')
  );

drop policy if exists "Admins can delete feedback" on public.feedback;
create policy "Admins can delete feedback"
  on public.feedback
  for delete
  to authenticated
  using (public.is_admin());
