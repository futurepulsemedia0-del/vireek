/*
  Rollback for 20290401000000_sidecar_mode.sql.  NOT RUN (no Postgres available when written).
  Destroys all Sidecar data (external_sources, external_customers, external_jobs, matches, runs, review queue,
  advisories, parallel reports, audit events) and the Sidecar columns on external_invoices / external_payments.
  It does NOT touch customers, jobs, invoices or any Vireek-native record. Rows in the original external_* tables
  keep their original columns. Take a backup first. Refuses to run while any ZIP export job still exists.
*/
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.export_jobs WHERE format = 'zip') THEN
    RAISE EXCEPTION 'rollback: export_jobs still has zip rows; delete them (and their storage objects) first';
  END IF;
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'tenant-full-exports') THEN
    RAISE EXCEPTION 'rollback: bucket tenant-full-exports still has objects; remove them first';
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.sidecar_link_invoice(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.sidecar_mark_payment_applied(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.sidecar_export_storage_manifest(uuid);
DROP FUNCTION IF EXISTS public.sidecar_export_fks();
DROP FUNCTION IF EXISTS public.sidecar_export_inventory();
DROP FUNCTION IF EXISTS public.sidecar_purge_expired();
DROP FUNCTION IF EXISTS public.sidecar_disconnect_source(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.sidecar_apply_batch(uuid, uuid, uuid, text, jsonb, boolean);

DROP TABLE IF EXISTS public.sidecar_audit_events;
DROP FUNCTION IF EXISTS public.sidecar_audit_immutable();
DROP TABLE IF EXISTS public.sidecar_parallel_reports, public.sidecar_advisories, public.sidecar_recon_items,
                     public.sidecar_import_runs, public.external_customer_matches, public.external_jobs, public.external_customers;

ALTER TABLE public.external_invoices DROP CONSTRAINT IF EXISTS external_invoices_raw_payload_cap;
ALTER TABLE public.external_payments DROP CONSTRAINT IF EXISTS external_payments_raw_payload_cap;
ALTER TABLE public.external_invoices
  DROP COLUMN IF EXISTS external_source_id, DROP COLUMN IF EXISTS po_number, DROP COLUMN IF EXISTS customer_name,
  DROP COLUMN IF EXISTS fingerprint, DROP COLUMN IF EXISTS raw_payload, DROP COLUMN IF EXISTS import_run_id,
  DROP COLUMN IF EXISTS imported_at, DROP COLUMN IF EXISTS last_seen_at, DROP COLUMN IF EXISTS vireek_invoice_id;
ALTER TABLE public.external_payments
  DROP COLUMN IF EXISTS external_source_id, DROP COLUMN IF EXISTS fingerprint, DROP COLUMN IF EXISTS raw_payload,
  DROP COLUMN IF EXISTS import_run_id, DROP COLUMN IF EXISTS imported_at, DROP COLUMN IF EXISTS last_seen_at, DROP COLUMN IF EXISTS applied_at;
DROP TABLE IF EXISTS public.external_sources;

ALTER TABLE public.export_jobs DROP CONSTRAINT IF EXISTS export_jobs_format_check_v2;
ALTER TABLE public.export_jobs ADD CONSTRAINT export_jobs_format_check CHECK (format IN ('csv','xlsx','pdf'));

DROP FUNCTION IF EXISTS public.sidecar_enabled();
DROP FUNCTION IF EXISTS public.sidecar_enabled_for(uuid);
DELETE FROM public.feature_flags WHERE key IN ('sidecar_mode', 'sidecar_kill_switch');
DELETE FROM storage.buckets WHERE id = 'tenant-full-exports';

COMMIT;
