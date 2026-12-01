/*
  Registers the feature flag that gates the on-device inference spike
  (docs/mobile/on-device-inference.md). Default OFF, 0% rollout.

  Idempotent: safe to run more than once. No new table, so no new RLS is needed;
  public.feature_flags keeps the policies from 20270411000100_feature_flags.sql.
  Description is <= 500 chars (table CHECK) and name <= 80.

  Rollback: DELETE FROM public.feature_flags WHERE key = 'on_device_inference_spike';
*/

INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct)
VALUES (
  'on_device_inference_spike',
  'On-device inference spike',
  'Gates the measurement-only spike for offline transcription/intent on technician devices. Owner: mobile-platform. Remove after the spike report is accepted or rejected (see config/flags.registry.json).',
  false,
  0
)
ON CONFLICT (key) DO NOTHING;
