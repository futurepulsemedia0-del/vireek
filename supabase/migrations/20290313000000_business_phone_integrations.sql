/*
  Business phone integrations: per-account forwarding / SIP handoff configuration (generic guide + vendor slots).

  Access model: RLS enabled. Tenant SELECT is scoped by get_account_owner_id(); there are NO client write policies:
  all writes go through the phone-integrations-admin edge function (service role, after owner/permission check).
  Idempotent: safe to run more than once. Order: independent of other migrations (needs profiles + get_account_owner_id).

  Rollback: DROP TABLE IF EXISTS public.business_phone_integrations;  (new table, nothing else is altered)
*/

CREATE TABLE IF NOT EXISTS public.business_phone_integrations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vendor            text NOT NULL CHECK (vendor IN ('generic', 'ringcentral', 'dialpad', 'zoom_phone')),
  handoff_mode      text NOT NULL CHECK (handoff_mode IN ('forward_number', 'sip_uri')),
  forward_to_number text CHECK (forward_to_number IS NULL OR forward_to_number ~ '^\+[1-9][0-9]{6,14}$'),
  sip_uri           text CHECK (
                      sip_uri IS NULL OR (
                        length(sip_uri) <= 255
                        AND sip_uri ~* '^sips?:([A-Za-z0-9._+-]{1,64}@)?[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$'
                      )
                    ),
  ring_seconds      integer NOT NULL DEFAULT 20 CHECK (ring_seconds BETWEEN 5 AND 30),
  status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'configured', 'disabled')),
  notes             text CHECK (notes IS NULL OR length(notes) <= 500),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, vendor),
  -- A configured integration must actually have the target its mode needs.
  CONSTRAINT bpi_configured_has_target CHECK (
    status <> 'configured'
    OR (handoff_mode = 'forward_number' AND forward_to_number IS NOT NULL)
    OR (handoff_mode = 'sip_uri' AND sip_uri IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_bpi_user ON public.business_phone_integrations (user_id);

ALTER TABLE public.business_phone_integrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS bpi_select ON public.business_phone_integrations;
CREATE POLICY bpi_select ON public.business_phone_integrations
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.business_phone_integrations FROM anon, authenticated;
GRANT SELECT ON public.business_phone_integrations TO authenticated;
