-- Daily per-user dashboard route counters. No direct table access: definer functions only.
-- Rollback: drop function public.log_route_view(text); drop function public.route_usage(int); drop table public.route_usage_daily;
create table if not exists public.route_usage_daily (
  day date not null default (now() at time zone 'utc')::date,
  path text not null check (length(path) <= 160 and path ~ '^/dashboard(/[A-Za-z0-9_:-]+)*$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  views integer not null default 1,
  primary key (day, path, user_id)
);
create index if not exists route_usage_daily_user on public.route_usage_daily (user_id, day);
alter table public.route_usage_daily enable row level security;
revoke all on public.route_usage_daily from anon, authenticated;

create or replace function public.log_route_view(p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); today date := (now() at time zone 'utc')::date;
begin
  if uid is null or p_path is null or length(p_path) > 160 or p_path !~ '^/dashboard(/[A-Za-z0-9_:-]+)*$' then return; end if;
  if exists (select 1 from profiles where id = uid and is_staff) then return; end if;
  -- cap distinct paths per user per day so a hostile client cannot grow the table without bound
  if (select count(*) from route_usage_daily where user_id = uid and day = today) >= 300
     and not exists (select 1 from route_usage_daily where user_id = uid and day = today and path = p_path) then return; end if;
  insert into route_usage_daily as u (day, path, user_id) values (today, p_path, uid)
  on conflict (day, path, user_id) do update set views = least(u.views + 1, 1000);
end $$;

create or replace function public.route_usage(p_days int default 30)
returns table (path text, users bigint, views bigint, since date)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles p where p.id = auth.uid() and p.is_staff) then
    raise exception 'staff only' using errcode = '42501';
  end if;
  return query
    select u.path, count(distinct u.user_id), sum(u.views)::bigint, (select min(day) from route_usage_daily)
    from route_usage_daily u
    where u.day > (now() at time zone 'utc')::date - least(greatest(p_days, 1), 365)
    group by u.path;
end $$;

revoke all on function public.log_route_view(text), public.route_usage(int) from public, anon;
grant execute on function public.log_route_view(text), public.route_usage(int) to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('route-usage-retention', '17 3 * * *',
      $q$delete from public.route_usage_daily where day < current_date - 400$q$);
  end if;
end $$;
