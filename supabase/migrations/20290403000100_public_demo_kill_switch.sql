/*
  # Kill switch for the public "Talk to Sarah" demo (typed chat + voice gate)

  Read by supabase/functions/_shared/demo/demoGate.ts through kill_switch_snapshot(). Stopping it makes
  demo-chat and demo-voice-gate answer 503 {code:"stopped"} within ~15 s (guard TTL). It never touches
  inbound call answering for customers.

  Rollback: DELETE FROM public.kill_switches WHERE key = 'public_demo';  (lint:allow-destructive not needed
  here because rollback is manual and documented; the forward migration is a single idempotent INSERT).
*/
INSERT INTO public.kill_switches (key, label, description, risk)
VALUES (
  'public_demo',
  'Public Talk to Sarah demo',
  'Pauses the marketing-site demo: typed chat (demo-chat) and the voice admission gate (demo-voice-gate). Customer calls are unaffected.',
  'medium'
)
ON CONFLICT (key) DO NOTHING;
