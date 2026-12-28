drop policy if exists insight_actions_owner on public.insight_actions;
create policy insight_actions_owner on public.insight_actions for all to authenticated
  using (user_id = public.get_account_owner_id() and public.search_can_view_billing())
  with check (user_id = public.get_account_owner_id() and public.search_can_view_billing());

create table if not exists public.metric_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  metric_id text not null check (char_length(metric_id) <= 40),
  period text not null check (period in ('30d','90d','12m')),
  target numeric not null check (target > 0),
  primary key (user_id, metric_id, period)
);
alter table public.metric_goals enable row level security;
drop policy if exists metric_goals_owner on public.metric_goals;
create policy metric_goals_owner on public.metric_goals for all to authenticated
  using (user_id = public.get_account_owner_id() and public.search_can_view_billing())
  with check (user_id = public.get_account_owner_id() and public.search_can_view_billing());
revoke all on public.metric_goals from anon;
grant select, insert, update, delete on public.metric_goals to authenticated;
