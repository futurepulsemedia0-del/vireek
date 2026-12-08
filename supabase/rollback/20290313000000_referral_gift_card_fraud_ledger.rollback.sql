/*
  Rollback for 20290313000000_referral_gift_card_fraud_ledger.sql.
  Data in referral_program_settings and the new referral_conversions columns (attribution, holds) is deleted:
  export first if needed. Payouts already recorded are untouched. NOT LIVE-VERIFIED.
  After this file, re-run sections 2-4 of 20270412000000_referral_program.sql to restore the previous
  referral_conversions_before_write(), record_referral_payouts() and referral_conversion_details.
*/
BEGIN;

DROP FUNCTION IF EXISTS public.get_customer_referral_ledger(uuid);
DROP FUNCTION IF EXISTS public.resolve_referral_hold(uuid, text, text);
DROP TRIGGER IF EXISTS trg_referral_attribute_job ON jobs;
DROP TRIGGER IF EXISTS trg_referral_attribute_customer ON customers;
DROP FUNCTION IF EXISTS public.referral_attribute_job();
DROP FUNCTION IF EXISTS public.referral_attribute_customer();

-- The view must stop reading the new columns before they can be dropped.
CREATE OR REPLACE VIEW referral_conversion_details WITH (security_invoker = true) AS
SELECT cv.id, cv.user_id, cv.referral_code_id, rc.code, rc.customer_id AS referrer_customer_id, rcust.name AS referrer_name,
       cv.referred_customer_id, refd.name AS referred_name, cv.status, cv.created_at, cv.converted_at, cv.rewarded_at,
       cv.reward_type, cv.reward_value, cv.reward_amount, cv.qualifying_amount, cv.rule_id,
       rp.id AS payout_id, rp.method AS payout_method, rp.paid_at AS payout_paid_at
FROM referral_conversions cv
JOIN referral_codes rc ON rc.id = cv.referral_code_id
LEFT JOIN customers rcust ON rcust.id = rc.customer_id
LEFT JOIN customers refd ON refd.id = cv.referred_customer_id
LEFT JOIN referral_payouts rp ON rp.conversion_id = cv.id AND rp.voided_at IS NULL;

ALTER TABLE referral_conversions
  DROP COLUMN IF EXISTS hold_note, DROP COLUMN IF EXISTS hold_resolved_by, DROP COLUMN IF EXISTS hold_resolved_at,
  DROP COLUMN IF EXISTS hold_resolution, DROP COLUMN IF EXISTS hold_reasons, DROP COLUMN IF EXISTS held_at,
  DROP COLUMN IF EXISTS attributed_at, DROP COLUMN IF EXISTS attributed_job_id;

DROP FUNCTION IF EXISTS public.referral_mask_name(text);
DROP FUNCTION IF EXISTS public.referral_norm_email(text);
DROP FUNCTION IF EXISTS public.referral_norm_phone(text);
DROP TABLE IF EXISTS referral_program_settings;

-- gift_card rows must be converted before the old 3-value constraints can return.
UPDATE referral_reward_rules SET reward_type = 'credit' WHERE reward_type = 'gift_card';
UPDATE referral_codes SET reward_type = 'credit' WHERE reward_type = 'gift_card';
UPDATE referral_conversions SET reward_type = 'credit' WHERE reward_type = 'gift_card';
UPDATE referral_payouts SET reward_type = 'credit' WHERE reward_type = 'gift_card';
ALTER TABLE referral_reward_rules DROP CONSTRAINT IF EXISTS rrr_reward_type_gift_check;
ALTER TABLE referral_codes DROP CONSTRAINT IF EXISTS referral_codes_reward_type_gift_check;
ALTER TABLE referral_conversions DROP CONSTRAINT IF EXISTS referral_conversions_reward_type_gift_check;
ALTER TABLE referral_payouts DROP CONSTRAINT IF EXISTS rp_reward_type_gift_check;
ALTER TABLE referral_reward_rules ADD CONSTRAINT rrr_type_check CHECK (reward_type IN ('credit', 'discount', 'cash'));
ALTER TABLE referral_codes ADD CONSTRAINT referral_codes_reward_type_check CHECK (reward_type IN ('credit', 'discount', 'cash'));
ALTER TABLE referral_conversions ADD CONSTRAINT referral_conversions_reward_type_check CHECK (reward_type IN ('credit', 'discount', 'cash'));
ALTER TABLE referral_payouts ADD CONSTRAINT rp_type_check CHECK (reward_type IN ('credit', 'discount', 'cash'));

COMMIT;
