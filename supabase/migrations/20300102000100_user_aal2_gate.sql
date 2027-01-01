/*
  # Server-side two-factor enforcement for every account that enrolled a factor.
  Without it a stolen password gives an AAL1 token that can call the REST API directly.

  OFF after applying. Enable : update public.staff_security_settings set require_user_aal2 = true;
                      Disable: update public.staff_security_settings set require_user_aal2 = false;
  Covers PostgREST (tables, views, RPC) and Storage. NOT Edge Functions or Realtime.
  Remove: alter role authenticator set pgrst.db_pre_request = 'public.staff_aal2_pre_request';
          notify pgrst, 'reload config';
          drop policy if exists mfa_aal2_required on storage.objects;
          drop function public.api_pre_request(), public.mfa_session_ok();
  Idempotent. Run AFTER 20290414000000_staff_aal2_gate.sql. Re-running that older file afterwards is refused by its own guard.
*/

alter table public.staff_security_settings add column if not exists require_user_aal2 boolean not null default false;

create or replace function public.mfa_session_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.role(), '') <> 'authenticated'
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not coalesce((select require_user_aal2 from public.staff_security_settings where id), false)
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
revoke all on function public.mfa_session_ok() from public;
grant execute on function public.mfa_session_ok() to anon, authenticated, service_role;

create or replace function public.api_pre_request()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.staff_aal2_pre_request();
  -- Calls the app must make before the second factor has been entered. All are scoped to auth.uid().
  if coalesce(current_setting('request.path', true), '') in
     ('/rpc/mfa_enforcement_state', '/rpc/legal_acceptance_status', '/rpc/record_login_event') then
    return;
  end if;
  if not public.mfa_session_ok() then
    raise exception 'mfa_required: complete two-factor authentication' using errcode = '42501';
  end if;
end
$$;
grant execute on function public.api_pre_request() to public;

do $$
declare
  existing text;
begin
  select split_part(cfg, '=', 2) into existing
    from pg_roles r, unnest(r.rolconfig) as cfg
   where r.rolname = 'authenticator' and cfg like 'pgrst.db_pre_request=%';
  if existing is not null and existing not in ('public.staff_aal2_pre_request', 'public.api_pre_request') then
    raise exception 'authenticator already has pgrst.db_pre_request = %; chain it manually', existing;
  end if;
end
$$;
alter role authenticator set pgrst.db_pre_request = 'public.api_pre_request';

drop policy if exists mfa_aal2_required on storage.objects;
create policy mfa_aal2_required on storage.objects as restrictive for all to authenticated
  using (public.mfa_session_ok()) with check (public.mfa_session_ok());

notify pgrst, 'reload config';
