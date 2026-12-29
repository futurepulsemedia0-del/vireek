\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE TABLE public.jobs(id int PRIMARY KEY, user_id int, job_status text);
CREATE TABLE public.contract_rescission_windows(job_id int, user_id int, work_hold boolean, status text, closes_at timestamptz);
\i supabase/migrations/20290415000000_rescission_work_hold_enforcement.sql
\i supabase/migrations/20290415000000_rescission_work_hold_enforcement.sql
INSERT INTO jobs SELECT g,1,'scheduled' FROM generate_series(1,6) g;
INSERT INTO contract_rescission_windows VALUES
 (1,1,true,'pending_notice',now()-interval '1 day'),(2,1,true,'open',now()+interval '1 day'),(3,1,true,'open',now()-interval '1 day'),
 (4,1,false,'open',now()+interval '1 day'),(5,2,true,'open',now()+interval '1 day'),(6,1,true,'waived',now()+interval '1 day');
DO $$
DECLARE i int; blocked boolean; expected boolean[] := ARRAY[true,true,false,false,false,false];
BEGIN
  FOR i IN 1..6 LOOP
    BEGIN UPDATE jobs SET job_status='in_progress' WHERE id=i; blocked:=false;
    EXCEPTION WHEN raise_exception THEN blocked:=true; END;
    IF blocked <> expected[i] THEN RAISE EXCEPTION 'case % failed', i; END IF;
  END LOOP;
  UPDATE jobs SET job_status='en_route' WHERE id=2;
  BEGIN INSERT INTO jobs VALUES (7,1,'in_progress'); EXCEPTION WHEN others THEN RAISE; END;
  RAISE NOTICE 'ALL PASSED';
END $$;
