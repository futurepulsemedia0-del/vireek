/*
# Feature flag: warm_transfer_on_call (default OFF, per-tenant rollout)

The voice webhook reads WARM_TRANSFER_ON_CALL (off | shadow | on) as the global ceiling. With "on", a tenant is
served warm transfer only when this flag is on for it (enabled + rollout, or a per-tenant override). Everyone else
stays in shadow (a ledger row is written, the caller gets today's behaviour).

Turn it on for one tenant: insert a row into feature_flag_overrides for this flag (state 'on'), or use the flag UI.
Rollback: set enabled = false, rollout_pct = 0 (or WARM_TRANSFER_ON_CALL=off, which wins over everything).
*/

INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct, owner, kind, risk, expires_at)
VALUES (
  'warm_transfer_on_call',
  'Warm transfer to on-call',
  'Live-call transfer to the on-call person with a spoken briefing. Global ceiling: env WARM_TRANSFER_ON_CALL. Release flag, remove after rollout.',
  false, 0, 'platform-oncall', 'release', 'high', TIMESTAMPTZ '2027-06-01 00:00:00+00'
)
ON CONFLICT (key) DO NOTHING;
