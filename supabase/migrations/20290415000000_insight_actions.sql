create table if not exists public.insight_actions (
  user_id uuid not null references auth.users(id) on delete cascade,
  rule_id text not null check (rule_id in ('overdue','weekend','rework')),
  status text not null check (status in ('applied','dismissed')),
  baseline numeric check (baseline between 0 and 1),
  acted_at timestamptz not null default now(),
  primary key (user_id, rule_id)
);
alter table public.insight_actions enable row level security;
drop policy if exists insight_actions_owner on public.insight_actions;
create policy insight_actions_owner on public.insight_actions for all to authenticated
  using (user_id = public.get_account_owner_id())
  with check (user_id = public.get_account_owner_id());
revoke all on public.insight_actions from anon;
grant select, insert, update, delete on public.insight_actions to authenticated;
