create table if not exists public.lab_feedback (
  id uuid primary key default gen_random_uuid(),
  account_owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path text not null check (path like '/dashboard/%'),
  useful boolean not null,
  reason text check (reason in ('wrong_numbers','hard_to_use','not_needed')),
  created_at timestamptz not null default now()
);
create index if not exists lab_feedback_owner_idx on public.lab_feedback (account_owner_id, created_at desc);
alter table public.lab_feedback enable row level security;
drop policy if exists lab_feedback_owner on public.lab_feedback;
create policy lab_feedback_owner on public.lab_feedback for all to authenticated
  using (account_owner_id = auth.uid()) with check (account_owner_id = auth.uid());
revoke all on public.lab_feedback from anon, authenticated;
grant select, insert on public.lab_feedback to authenticated;
