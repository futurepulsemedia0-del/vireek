-- Run on a LOCAL or staging database after the migration: psql -v ON_ERROR_STOP=1 -f supabase/tests/manual/call_lead_capture.sql
-- Everything is rolled back. Needs an existing auth user id: add -v uid=<uuid>.
BEGIN;
SELECT set_config('test.uid', :'uid', true);
DO $$
DECLARE u uuid := current_setting('test.uid')::uuid; r jsonb; r2 jsonb; c1 uuid; n int; l public.leads%ROWTYPE;
BEGIN
  INSERT INTO calls (user_id, vapi_call_id, caller_phone) VALUES (u, 'clc-1', '+16125550190') RETURNING id INTO c1;
  r := capture_call_lead(u, 'clc-1', 'live', 'Lena', NULL, NULL, 'Drain blocked');
  ASSERT r->>'status' = 'created' AND r->'missing' = '["address"]'::jsonb, 'create: ' || r::text;
  r2 := capture_call_lead(u, 'clc-1', 'live', 'Lena Ortiz', NULL, '40 Cedar Street', NULL);
  ASSERT r2->>'status' = 'updated' AND r2->>'lead_id' = r->>'lead_id', 'idempotent';
  SELECT * INTO l FROM leads WHERE id = (r->>'lead_id')::uuid;
  ASSERT l.name = 'Lena Ortiz' AND l.address = '40 Cedar Street' AND l.phone = '+16125550190', 'live correction';
  UPDATE leads SET name = 'Edited By Staff' WHERE id = l.id;
  PERFORM capture_call_lead(u, 'clc-1', 'live', 'Overwrite', NULL, NULL, NULL);
  PERFORM capture_call_lead(u, 'clc-1', 'post_call', 'Overwrite', NULL, '99 Other', NULL);
  SELECT * INTO l FROM leads WHERE id = l.id;
  ASSERT l.name = 'Edited By Staff' AND l.address = '40 Cedar Street', 'human edit and post_call never overwrite';

  INSERT INTO calls (user_id, vapi_call_id, caller_phone) VALUES (u, 'clc-2', '+16125550190');
  r2 := capture_call_lead(u, 'clc-2', 'post_call', NULL, NULL, NULL, 'Water heater too');
  PERFORM capture_call_lead(u, 'clc-2', 'post_call', NULL, NULL, NULL, 'Water heater too');
  ASSERT r2->>'lead_id' = r->>'lead_id', 'repeat caller attaches';
  SELECT * INTO l FROM leads WHERE id = l.id;
  ASSERT (length(l.notes) - length(replace(l.notes, 'Water heater', ''))) = length('Water heater'), 'note appended once';

  INSERT INTO calls (user_id, vapi_call_id) VALUES (u, 'clc-3');
  ASSERT capture_call_lead(u, 'clc-3', 'post_call', 'Nobody', NULL, NULL, 'x')->>'reason' = 'no_contact', 'no contact';
  INSERT INTO calls (user_id, vapi_call_id, caller_phone, status) VALUES (u, 'clc-4', '+16125550111', 'spam');
  ASSERT capture_call_lead(u, 'clc-4', 'post_call')->>'reason' = 'spam', 'spam';
  ASSERT capture_call_lead(gen_random_uuid(), 'clc-1', 'live', 'Evil')->>'reason' = 'call_not_found', 'tenant isolation';

  INSERT INTO calls (user_id, vapi_call_id, caller_phone) VALUES (u, 'clc-5', '+16125550122') RETURNING id INTO c1;
  INSERT INTO jobs (user_id, call_id, customer_name, address, service_type) VALUES (u, c1, 'Sam', '1 Elm', 'Furnace');
  r := capture_call_lead(u, 'clc-5', 'post_call');
  SELECT * INTO l FROM leads WHERE id = (r->>'lead_id')::uuid;
  ASSERT l.stage = 'won' AND l.address = '1 Elm' AND l.name = 'Sam', 'booked call';
  SELECT count(*) INTO n FROM jobs WHERE call_id = c1 AND lead_id = l.id;
  ASSERT n = 1, 'job linked';

  UPDATE leads SET deleted_at = now() WHERE id = l.id;
  UPDATE jobs SET lead_id = NULL WHERE call_id = c1;
  ASSERT capture_call_lead(u, 'clc-5', 'post_call')->>'reason' = 'deleted_by_user', 'no resurrection';

  ASSERT NOT has_function_privilege('authenticated', 'public.capture_call_lead(uuid,text,text,text,text,text,text)', 'EXECUTE'), 'authz';
  ASSERT NOT has_function_privilege('anon', 'public.capture_call_lead(uuid,text,text,text,text,text,text)', 'EXECUTE'), 'authz anon';
  RAISE NOTICE 'call_lead_capture: all assertions passed';
END $$;
ROLLBACK;
