/*
  # Kill switch for AI call-disposition auto-tagging

  Flag `call_disposition_auto_tag` (kind ops, permanent master switch). Seeded ON at 100 %, so
  behaviour does not change on deploy. Turning it off (or adding a per-tenant 'off' override)
  stops autoTagCallDisposition() before it reads or writes anything; staff tagging is unaffected.

  Requires: public.feature_flags with kind and risk columns (20280501000000_release_safety_core.sql).
  Evaluated with public.flag_evaluate(p_key, p_tenant) in
  supabase/functions/_shared/call-dispositions/autoDisposition.ts.

  Rollback: DELETE FROM public.feature_flags WHERE key = 'call_disposition_auto_tag';
  (a missing row evaluates to OFF, i.e. auto-tagging stops; remove the gate in the edge function first
  if you want it to keep running).
*/
INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct, kind, risk)
VALUES (
  'call_disposition_auto_tag',
  'Call disposition auto-tagging',
  'Master switch for deterministic AI tagging of ended calls (spam, booked, no answer). Staff tagging is not affected. Owner: platform-oncall.',
  true, 100, 'ops', 'low'
)
ON CONFLICT (key) DO NOTHING;
