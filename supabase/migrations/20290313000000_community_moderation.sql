/*
# Community moderation (report abuse + moderation queue)

## چی اضافه می‌کنه
- community_threads / community_replies: ستون‌های is_hidden, hidden_reason, hidden_at, hidden_by.
- community_reports: گزارش کاربر روی thread یا reply (هر کاربر روی هر آیتم فقط یک گزارش).
- community_moderation_actions: audit append-only از همه‌ی کارهای moderator.
- RPCها: report_community_content (هر کاربر authenticated)،
  community_moderation_queue / resolve_community_report / set_community_content_hidden /
  community_moderation_metrics (فقط profiles.is_staff از طریق public.is_vireek_staff).

## امنیت
- هیچ INSERT/UPDATE/DELETE مستقیمی روی community_reports و community_moderation_actions مجاز نیست؛
  فقط از طریق RPC (SECURITY DEFINER, search_path=public).
- محتوای hidden فقط برای نویسنده‌ش و staff قابل خوندنه (policy SELECT جایگزین شد).
- نقش «moderator» در نسخه‌ی ۱ = staff (profiles.is_staff). نقش «manager» در دیتابیس وجود نداره (TODO(owner)).
- rollback: docs/community/community-program.md بخش Rollback.
*/

-- ---------------------------------------------------------------
-- 1) ستون‌های hide
-- ---------------------------------------------------------------
alter table public.community_threads
  add column if not exists is_hidden boolean not null default false,
  add column if not exists hidden_reason text,
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by uuid references auth.users(id) on delete set null;

alter table public.community_replies
  add column if not exists is_hidden boolean not null default false,
  add column if not exists hidden_reason text,
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by uuid references auth.users(id) on delete set null;

-- ---------------------------------------------------------------
-- 2) SELECT policy: محتوای hidden فقط برای نویسنده و staff
-- ---------------------------------------------------------------
drop policy if exists "Authenticated users view community threads" on public.community_threads;
drop policy if exists "Users view visible community threads" on public.community_threads;
create policy "Users view visible community threads"
  on public.community_threads
  for select
  to authenticated
  using (is_hidden = false or author_id = auth.uid() or public.is_vireek_staff(auth.uid()));

drop policy if exists "Authenticated users view community replies" on public.community_replies;
drop policy if exists "Users view visible community replies" on public.community_replies;
create policy "Users view visible community replies"
  on public.community_replies
  for select
  to authenticated
  using (
    public.is_vireek_staff(auth.uid())
    or (
      (is_hidden = false or author_id = auth.uid())
      and exists (select 1 from public.community_threads t where t.id = community_replies.thread_id)
    )
  );

-- ---------------------------------------------------------------
-- 3) گزارش‌ها
-- ---------------------------------------------------------------
create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('thread', 'reply')),
  target_id uuid not null,
  thread_id uuid not null references public.community_threads(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'off_topic', 'sensitive_data', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000),
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

create index if not exists community_reports_status_idx on public.community_reports (status, created_at);
create index if not exists community_reports_target_idx on public.community_reports (target_type, target_id);
create index if not exists community_reports_thread_idx on public.community_reports (thread_id);
create index if not exists community_reports_reporter_idx on public.community_reports (reporter_id, created_at desc);

alter table public.community_reports enable row level security;

drop policy if exists "Reporters and staff view community reports" on public.community_reports;
create policy "Reporters and staff view community reports"
  on public.community_reports
  for select
  to authenticated
  using (reporter_id = auth.uid() or public.is_vireek_staff(auth.uid()));
-- عمداً INSERT/UPDATE/DELETE policy نداریم؛ فقط RPC.

-- ---------------------------------------------------------------
-- 4) audit append-only
-- ---------------------------------------------------------------
create table if not exists public.community_moderation_actions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('hide', 'unhide', 'report_actioned', 'report_dismissed')),
  target_type text not null check (target_type in ('thread', 'reply')),
  target_id uuid not null,
  report_id uuid references public.community_reports(id) on delete set null,
  note text check (note is null or char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists community_moderation_actions_target_idx on public.community_moderation_actions (target_type, target_id, created_at desc);
create index if not exists community_moderation_actions_created_idx on public.community_moderation_actions (created_at desc);

alter table public.community_moderation_actions enable row level security;

drop policy if exists "Staff view community moderation actions" on public.community_moderation_actions;
create policy "Staff view community moderation actions"
  on public.community_moderation_actions
  for select
  to authenticated
  using (public.is_vireek_staff(auth.uid()));

create or replace function public.community_moderation_actions_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'community_moderation_actions is append-only' using errcode = 'insufficient_privilege';
end;
$$;

drop trigger if exists trg_community_moderation_actions_immutable on public.community_moderation_actions;
create trigger trg_community_moderation_actions_immutable
  before update or delete on public.community_moderation_actions
  for each row execute function public.community_moderation_actions_immutable();

-- ---------------------------------------------------------------
-- 5) RPCها
-- ---------------------------------------------------------------

-- reply روی thread مخفی/ناموجود ممکن نیست (باقی رفتار create_community_reply بدون تغییر).
create or replace function public.create_community_reply(p_thread_id uuid, p_body text, p_author_name text)
returns public.community_replies
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reply public.community_replies;
  v_hidden boolean;
begin
  select is_hidden into v_hidden from public.community_threads where id = p_thread_id;
  if v_hidden is null then
    raise exception 'Thread not found';
  end if;
  if v_hidden then
    raise exception 'This thread is not open for replies';
  end if;

  insert into public.community_replies (thread_id, author_id, author_name, body)
  values (p_thread_id, auth.uid(), p_author_name, p_body)
  returning * into v_reply;

  update public.community_threads
  set reply_count = reply_count + 1, updated_at = now()
  where id = p_thread_id;

  return v_reply;
end;
$$;

grant execute on function public.create_community_reply(uuid, text, text) to authenticated;

create or replace function public.report_community_content(
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_thread_id uuid;
  v_author uuid;
  v_hidden boolean;
  v_id uuid;
  v_recent integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_target_type not in ('thread', 'reply') then
    raise exception 'Invalid target_type';
  end if;
  if p_reason not in ('spam', 'harassment', 'off_topic', 'sensitive_data', 'other') then
    raise exception 'Invalid reason';
  end if;
  if p_details is not null and char_length(p_details) > 1000 then
    raise exception 'Details too long';
  end if;

  if p_target_type = 'thread' then
    select id, author_id, is_hidden into v_thread_id, v_author, v_hidden from public.community_threads where id = p_target_id;
  else
    select thread_id, author_id, is_hidden into v_thread_id, v_author, v_hidden from public.community_replies where id = p_target_id;
  end if;

  if v_thread_id is null or coalesce(v_hidden, false) then
    raise exception 'Content not found';
  end if;
  if v_author is not distinct from v_uid then
    raise exception 'You cannot report your own content';
  end if;

  -- idempotent: a repeat report on the same item returns the existing report
  select id into v_id from public.community_reports
  where reporter_id = v_uid and target_type = p_target_type and target_id = p_target_id;
  if v_id is not null then
    return v_id;
  end if;

  select count(*) into v_recent from public.community_reports
  where reporter_id = v_uid and created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'Too many reports. Please try again later.' using errcode = '54000';
  end if;

  insert into public.community_reports (target_type, target_id, thread_id, reporter_id, reason, details)
  values (p_target_type, p_target_id, v_thread_id, v_uid, p_reason, nullif(btrim(coalesce(p_details, '')), ''))
  on conflict (reporter_id, target_type, target_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.community_reports
    where reporter_id = v_uid and target_type = p_target_type and target_id = p_target_id;
  end if;
  return v_id;
end;
$$;

revoke all on function public.report_community_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_community_content(text, uuid, text, text) to authenticated;

create or replace function public.community_moderation_queue(
  p_status text default 'open',
  p_limit integer default 50,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_rows jsonb;
begin
  if not public.is_vireek_staff(auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in ('open', 'actioned', 'dismissed') then
    raise exception 'Invalid status';
  end if;

  select coalesce(jsonb_agg(row_to_json(q)::jsonb order by q.created_at asc), '[]'::jsonb) into v_rows
  from (
    select
      r.id, r.target_type, r.target_id, r.thread_id, r.reason, r.details, r.status, r.created_at,
      r.resolved_at, r.resolution_note,
      (select count(*) from public.community_reports o
        where o.target_type = r.target_type and o.target_id = r.target_id and o.status = 'open')::int as open_reports_on_target,
      case r.target_type when 'thread' then t.title else null end as thread_title,
      left(case r.target_type when 'thread' then t.body else rp.body end, 400) as excerpt,
      case r.target_type when 'thread' then t.author_name else rp.author_name end as author_name,
      coalesce(case r.target_type when 'thread' then t.is_hidden else rp.is_hidden end, false) as is_hidden
    from public.community_reports r
    left join public.community_threads t on r.target_type = 'thread' and t.id = r.target_id
    left join public.community_replies rp on r.target_type = 'reply' and rp.id = r.target_id
    where r.status = p_status
      and (p_before is null or r.created_at < p_before)
    order by r.created_at asc
    limit v_limit
  ) q;

  return v_rows;
end;
$$;

revoke all on function public.community_moderation_queue(text, integer, timestamptz) from public, anon;
grant execute on function public.community_moderation_queue(text, integer, timestamptz) to authenticated;

create or replace function public.set_community_content_hidden(
  p_target_type text,
  p_target_id uuid,
  p_hidden boolean,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if not public.is_vireek_staff(v_uid) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_target_type not in ('thread', 'reply') then
    raise exception 'Invalid target_type';
  end if;
  if p_reason is not null and char_length(p_reason) > 1000 then
    raise exception 'Reason too long';
  end if;

  if p_target_type = 'thread' then
    update public.community_threads
    set is_hidden = p_hidden,
        hidden_reason = case when p_hidden then nullif(btrim(coalesce(p_reason, '')), '') else null end,
        hidden_at = case when p_hidden then now() else null end,
        hidden_by = case when p_hidden then v_uid else null end
    where id = p_target_id;
  else
    update public.community_replies
    set is_hidden = p_hidden,
        hidden_reason = case when p_hidden then nullif(btrim(coalesce(p_reason, '')), '') else null end,
        hidden_at = case when p_hidden then now() else null end,
        hidden_by = case when p_hidden then v_uid else null end
    where id = p_target_id;
  end if;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Content not found';
  end if;

  insert into public.community_moderation_actions (actor_id, action, target_type, target_id, note)
  values (v_uid, case when p_hidden then 'hide' else 'unhide' end, p_target_type, p_target_id, nullif(btrim(coalesce(p_reason, '')), ''));
end;
$$;

revoke all on function public.set_community_content_hidden(text, uuid, boolean, text) from public, anon;
grant execute on function public.set_community_content_hidden(text, uuid, boolean, text) to authenticated;

create or replace function public.resolve_community_report(
  p_report_id uuid,
  p_resolution text,
  p_hide boolean default false,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report public.community_reports;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_other record;
begin
  if not public.is_vireek_staff(v_uid) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_resolution not in ('actioned', 'dismissed') then
    raise exception 'Invalid resolution';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'Note too long';
  end if;

  select * into v_report from public.community_reports where id = p_report_id for update;
  if not found then
    raise exception 'Report not found';
  end if;
  if v_report.status <> 'open' then
    raise exception 'Report already resolved';
  end if;

  if p_resolution = 'actioned' and p_hide then
    perform public.set_community_content_hidden(v_report.target_type, v_report.target_id, true, coalesce(v_note, 'Hidden after report: ' || v_report.reason));
  end if;

  -- hiding resolves every open report on the same item; otherwise only this report
  for v_other in
    select id from public.community_reports
    where status = 'open'
      and (id = p_report_id or (p_resolution = 'actioned' and p_hide and target_type = v_report.target_type and target_id = v_report.target_id))
    for update
  loop
    update public.community_reports
    set status = p_resolution, resolved_by = v_uid, resolved_at = now(), resolution_note = v_note
    where id = v_other.id;

    insert into public.community_moderation_actions (actor_id, action, target_type, target_id, report_id, note)
    values (v_uid, case p_resolution when 'actioned' then 'report_actioned' else 'report_dismissed' end,
            v_report.target_type, v_report.target_id, v_other.id, v_note);
  end loop;
end;
$$;

revoke all on function public.resolve_community_report(uuid, text, boolean, text) from public, anon;
grant execute on function public.resolve_community_report(uuid, text, boolean, text) to authenticated;

create or replace function public.community_moderation_metrics(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamptz;
  v_result jsonb;
begin
  if not public.is_vireek_staff(auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_since := now() - make_interval(days => v_days);

  select jsonb_build_object(
    'days', v_days,
    'open_reports', (select count(*) from public.community_reports where status = 'open'),
    'oldest_open_hours', (select round((extract(epoch from (now() - min(created_at))) / 3600)::numeric, 1) from public.community_reports where status = 'open'),
    'reports_in_window', (select count(*) from public.community_reports where created_at >= v_since),
    'actioned_in_window', (select count(*) from public.community_reports where status = 'actioned' and resolved_at >= v_since),
    'dismissed_in_window', (select count(*) from public.community_reports where status = 'dismissed' and resolved_at >= v_since),
    'median_hours_to_resolve', (
      select round((percentile_cont(0.5) within group (order by extract(epoch from (resolved_at - created_at)) / 3600))::numeric, 1)
      from public.community_reports where status <> 'open' and resolved_at >= v_since
    ),
    'hidden_items', (
      (select count(*) from public.community_threads where is_hidden)
      + (select count(*) from public.community_replies where is_hidden)
    ),
    'posts_in_window', (
      (select count(*) from public.community_threads where created_at >= v_since)
      + (select count(*) from public.community_replies where created_at >= v_since)
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.community_moderation_metrics(integer) from public, anon;
grant execute on function public.community_moderation_metrics(integer) to authenticated;
