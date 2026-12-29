-- Run on a DISPOSABLE database after all migrations: psql -v ON_ERROR_STOP=1 -f this_file. Rolls back.
BEGIN;
INSERT INTO auth.users(id, email) VALUES ('00000000-0000-0000-0000-0000000000a1','hq@t.test'),('00000000-0000-0000-0000-0000000000b1','br@t.test') ON CONFLICT DO NOTHING;
INSERT INTO profiles(id) SELECT id FROM auth.users WHERE email IN ('hq@t.test','br@t.test') ON CONFLICT DO NOTHING;
INSERT INTO franchise_groups(id, owner_id, name) VALUES ('00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000a1','T');
INSERT INTO franchise_locations(id, franchise_group_id, location_profile_id, invited_email, label, status, joined_at)
VALUES ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000b1','br@t.test','Branch','active', now());
INSERT INTO franchise_price_policies(id, franchise_group_id, service_name, price_cents, enforcement)
VALUES ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-00000000000f','Tune-up', 10000, 'mandatory');
INSERT INTO price_book_items(user_id, service_name, price_cents) VALUES ('00000000-0000-0000-0000-0000000000b1','tune-up', 9000);
SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-0000-0000-0000000000a1', true), set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true);
DO $$
DECLARE g uuid := '00000000-0000-0000-0000-00000000000f'; p uuid := '00000000-0000-0000-0000-0000000000d1'; l uuid := '00000000-0000-0000-0000-0000000000c1'; pub uuid; n int; s text;
BEGIN
  ASSERT (SELECT count(*) FROM franchise_locations) = 1, 'HQ cannot read locations';
  SELECT state INTO s FROM get_franchise_standards_matrix(g); ASSERT s = 'drift', 'expected drift, got ' || s;
  PERFORM franchise_resolve_drift(p, l, 'keep', 'permit');
  SELECT state INTO s FROM get_franchise_standards_matrix(g); ASSERT s = 'override', 'expected override';
  SELECT changed INTO n FROM franchise_publish_policy(p, 10000); ASSERT n = 0, 'override must be skipped';
  PERFORM franchise_resolve_drift(p, l, 'revert');
  SELECT local_price_cents INTO n FROM get_franchise_standards_matrix(g); ASSERT n = 10000, 'revert failed';
  BEGIN PERFORM franchise_publish_policy(p, 1); ASSERT false, 'stale publish allowed'; EXCEPTION WHEN serialization_failure THEN NULL; END;
  UPDATE franchise_price_policies SET price_cents = 12000 WHERE id = p;
  SELECT publish_id, changed INTO pub, n FROM franchise_publish_policy(p, 12000); ASSERT n = 1, 'publish count';
  ASSERT franchise_undo_publish(pub) = 1, 'undo count';
  SELECT local_price_cents INTO n FROM get_franchise_standards_matrix(g); ASSERT n = 10000, 'undo value';
  ASSERT franchise_undo_publish(pub) = 0, 'undo must be idempotent';
  BEGIN INSERT INTO franchise_network_audit(franchise_group_id, actor_id, action, subject) VALUES (g, g, 'published', 'x'); ASSERT false, 'direct insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('test.uid','00000000-0000-0000-0000-0000000000b1', true); PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1', true);
  BEGIN PERFORM get_franchise_network_compare(g); ASSERT false, 'branch read HQ data'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM franchise_publish_policy(p, 12000); ASSERT false, 'branch published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT (SELECT count(*) FROM franchise_network_audit) = 0, 'branch saw audit';
  ASSERT get_my_franchise_branch()->>'label' = 'Branch', 'branch view';
  RAISE NOTICE 'ALL ASSERTIONS PASSED';
END $$;
ROLLBACK;
