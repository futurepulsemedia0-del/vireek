-- Optional server-side MFA rule for staff (VIREEK ONE).
--
-- Problem: every staff RPC / RLS policy checks profiles.is_staff, but none requires AAL2, so a stolen staff
-- password is enough to call the API directly, whatever the console UI demands.
--
-- Fix: a PostgREST pre-request hook that refuses AAL1 requests from staff accounts. It is OFF until
-- staff_security_settings.require_aal2 is set, so applying this file changes no behaviour.
-- Covers PostgREST (tables, views, RPC). It does NOT cover Edge Functions, Storage or Realtime.
--
-- Enable  : update public.staff_security_settings set require_aal2 = true;
-- Disable : update public.staff_security_settings set require_aal2 = false;
-- Remove  : alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
--           drop function public.staff_aal2_pre_request(); drop table public.staff_security_settings;

do $$
declare
  existing text;
begin
  select split_part(cfg, '=', 2) into existing
    from pg_roles r, unnest(r.rolconfig) as cfg
   where r.rolname = 'authenticator' and cfg like 'pgrst.db_pre_request=%';
  -- Never silently replace a hook configured outside this repository.
  if existing is not null and existing <> 'public.staff_aal2_pre_request' then
    raise exception 'authenticator already has pgrst.db_pre_request = %; chain it manually before applying', existing;
  end if;
end
$$;

create table if not exists public.staff_security_settings (
  id boolean primary key default true check (id),
  require_aal2 boolean not null default false
);
insert into public.staff_security_settings (id) values (true) on conflict (id) do nothing;

alter table public.staff_security_settings enable row level security;
revoke all on public.staff_security_settings from public, anon, authenticated;

create or replace function public.staff_aal2_pre_request()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return; end if;
  if coalesce(auth.jwt() ->> 'aal', '') = 'aal2' then return; end if;
  if not exists (select 1 from public.staff_security_settings where require_aal2) then return; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and is_staff) then
    -- Same break-glass rule as mfa_enforcement_state(): an unexpired, unrevoked grant.
    if exists (
      select 1 from public.mfa_audit_events g
       where g.event = 'break_glass_granted' and g.subject_user_id = auth.uid() and g.expires_at > now()
         and not exists (select 1 from public.mfa_audit_events r where r.event = 'break_glass_revoked' and r.grant_id = g.id)
    ) then return; end if;
    raise exception 'mfa_required: staff accounts must complete two-factor authentication'
      using errcode = '42501';
  end if;
end
$$;

-- The hook runs as the request role, so every API role must be able to execute it.
grant execute on function public.staff_aal2_pre_request() to public;

alter role authenticator set pgrst.db_pre_request = 'public.staff_aal2_pre_request';
notify pgrst, 'reload config';
