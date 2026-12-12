-- Manual / staging verification for Call Inspector hardening (20290404000000).
-- NOT RUN against the real schema by the author. The same assertions were executed on PostgreSQL 16 against a stub auth schema + real extracts (see report).
-- Run in the SQL editor of a STAGING project. Replace <STAFF_ID> (profiles.is_staff = true, MFA state as noted), <PLAIN_ID> (not staff),
-- <CALL_ID> (an existing calls.vapi_call_id) and <TENANT_ID> (that call's calls.user_id). Wrap in a transaction and ROLLBACK.
begin;
-- helper for each step:  set local role authenticated;
--   select set_config('request.jwt.claims', '{"sub":"<ID>","role":"authenticated","aal":"aal2","amr":[{"method":"password","timestamp":<now epoch>}]}', true);
-- 1) <PLAIN_ID>:  select public.inspector_log_access('view','<CALL_ID>','support ticket 4521');     -- expect 42501 forbidden
-- 2) <STAFF_ID> with amr timestamp 1 hour old:  same call                                           -- expect 42501 step_up_required
-- 3) <STAFF_ID>, fresh sign-in, aal2:  same call                                                    -- expect OK; new call_inspector_audit row with target_user_id = <TENANT_ID>
-- 4) <STAFF_ID> with a verified MFA factor but "aal":"aal1"                                         -- expect 42501 step_up_required
-- 5) action 'transcript':  select public.inspector_log_access('transcript','<CALL_ID>','support ticket 4521');
--      then (as admin) select * from sensitive_read_log where account_id = '<TENANT_ID>' and actor_kind = 'staff';   -- expect 1 row, asset_class 'transcript'
-- 6) as admin: update public.call_inspector_policy set transcripts_per_hour = 1;  repeat step 5 with another call -- expect SR429 and no extra audit row
-- 7) as admin: update public.call_inspector_policy set enabled = false;  any action                 -- expect 55000 inspector_disabled
-- 8) as authenticated: select * from public.call_inspector_policy;                                    -- expect 42501 (no client grants)
rollback;
