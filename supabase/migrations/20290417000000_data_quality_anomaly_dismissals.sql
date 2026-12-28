-- Lets an anomaly be dismissed with a reason. Requires 20290415000000.
ALTER TABLE public.data_quality_dismissals DROP CONSTRAINT IF EXISTS data_quality_dismissals_check_kind_check;
ALTER TABLE public.data_quality_dismissals ADD CONSTRAINT data_quality_dismissals_check_kind_check CHECK (check_kind IN
  ('missing_phone','missing_address','missing_email','unmatched_equipment','job_without_cost','no_consent',
   'anomaly_jobs','anomaly_leads'));
