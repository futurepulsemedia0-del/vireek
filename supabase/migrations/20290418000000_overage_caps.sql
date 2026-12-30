-- Owner-set ceiling on billable overage minutes per account. No row = no cap (current behaviour).
create table if not exists public.overage_caps (
  account_id uuid primary key references public.profiles(id) on delete cascade,
  max_overage_minutes integer not null check (max_overage_minutes between 0 and 100000),
  updated_at timestamptz not null default now()
);
alter table public.overage_caps enable row level security;
revoke all on public.overage_caps from anon;
grant select, insert, update, delete on public.overage_caps to authenticated;

drop policy if exists overage_caps_read on public.overage_caps;
create policy overage_caps_read on public.overage_caps for select to authenticated
  using (account_id = public.get_account_owner_id());

drop policy if exists overage_caps_owner_write on public.overage_caps;
create policy overage_caps_owner_write on public.overage_caps for all to authenticated
  using (account_id = auth.uid() and public.get_account_owner_id() = auth.uid())
  with check (account_id = auth.uid() and public.get_account_owner_id() = auth.uid());

-- Rollback: drop table if exists public.overage_caps;
