/*
  # Customer data-rights ledger (task 33) - staff read model over the EXISTING consent records

  GAP ANALYSIS (verified by reading the repository, nothing was executed against a database)
    - Terms version accepted per account  -> ALREADY RECORDED: legal_acceptances (+ account_owner_id, content hash, source)
                                             joined to legal_document_versions (20290306000200 + 20290312000000).
    - Aggregate-statistics opt-in / out     -> ALREADY RECORDED with timestamps and terms_version:
                                             report_contribution_settings (current state) + report_consent_events (append-only ledger),
                                             set by set_report_contribution() (20280415000000). Other programmes: sde_consents +
                                             sde_consent_events (20270215000000), gated into the builders by cross_tenant_flows /
                                             xtl_contributes() (20290305000000).
    - Opt-out effect on FUTURE aggregates   -> ALREADY ENFORCED: report_eligible_orgs() and xtl_contributors() read consent live on
                                             every build. Published editions are not recalculated (draft clause 5).
    - Staff view per account                -> MISSING. Every one of those tables is readable only by the account owner (RLS),
                                             and staff_legal_acceptance_history() covers terms only. THIS is the gap.

  SO THIS MIGRATION ADDS NO TABLE AND CHANGES NO EXISTING OBJECT. It adds two read-only, staff-only, audited RPCs:
    staff_account_data_rights(account_id | email)  one account: terms accepted (history + latest vs published), every
                                                   programme with current state, timestamps, terms version, the consent
                                                   ledger, whether the account is used by the NEXT build, and each
                                                   cross-tenant flow with permitted true/false evaluated live.
    staff_data_rights_summary()                    platform counts (opted in / out, last 30 days) for the page header.

  NOT COVERED (listed so nobody assumes otherwise): opt-in flags kept in other tables (failure atlas, evidence marketplace,
  outcome-learning share flag, voice pooled priors, legacy per-feature flags). They are listed in
  docs/compliance/cross-tenant-data-flows.md section 3b and are NOT shown here yet - see docs/compliance/data-rights-ledger.md.

  LEGAL TEXT: none is introduced. Labels are descriptive only. Wording of the programme is in
  docs/state-of-calls/TOS_DPA_DRAFT_CLAUSES.md (DRAFT for counsel).

  SECURITY: SECURITY DEFINER, search_path pinned, is_vireek_staff() re-checked inside, EXECUTE revoked from PUBLIC/anon.
  Each single-account read writes an audit_log row on the viewed account's trail (log_audit_event), like
  staff_legal_acceptance_history(). Customer emails are shown only to staff.

  Idempotent (CREATE OR REPLACE). Run AFTER 20280415000000, 20270215000000, 20290305000000, 20290306000200 and 20290312000000.
  -- rollback: DROP FUNCTION IF EXISTS public.staff_data_rights_summary(); DROP FUNCTION IF EXISTS public.staff_account_data_rights(uuid, text);
*/

CREATE OR REPLACE FUNCTION public.staff_account_data_rights(p_account_id uuid DEFAULT NULL, p_email text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target uuid := p_account_id;
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_owner uuid;
  v_acct jsonb;
  v_acceptances jsonb;
  v_docs jsonb;
  v_programmes jsonb;
  v_flows jsonb;
  v_next_report boolean;
  v_deleting boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_target IS NULL AND v_email IS NOT NULL THEN
    SELECT u.id INTO v_target FROM auth.users u WHERE lower(u.email) = lower(v_email) LIMIT 1;
  END IF;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'account_required' USING ERRCODE = '22023';
  END IF;
  -- A team member id resolves to the account owner: consent belongs to the account owner.
  v_owner := public._membership_owner_id(v_target);
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT jsonb_build_object('account_id', v_owner, 'email', u.email, 'looked_up_id', v_target)
    INTO v_acct FROM auth.users u WHERE u.id = v_owner;
  IF v_acct IS NULL THEN v_acct := jsonb_build_object('account_id', v_owner, 'email', NULL, 'looked_up_id', v_target); END IF;

  -- ---- terms accepted by this account (owner or any person acting for it) --------------------
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.accepted_at DESC), '[]'::jsonb) INTO v_acceptances FROM (
    SELECT a.id, a.doc_key, a.version, v.title, a.accepted_at, a.source, a.content_sha256,
           u.email AS accepted_by_email, (a.user_id = v_owner) AS by_owner
      FROM public.legal_acceptances a
      JOIN public.legal_document_versions v ON v.id = a.version_id
      LEFT JOIN auth.users u ON u.id = a.user_id
     WHERE a.account_owner_id = v_owner OR a.user_id = v_owner
     ORDER BY a.accepted_at DESC
     LIMIT 100
  ) t;

  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.doc_key), '[]'::jsonb) INTO v_docs FROM (
    SELECT p.doc_key,
           p.latest_published,
           acc.accepted_version,
           acc.accepted_at,
           (acc.accepted_version IS NOT NULL AND acc.accepted_version >= p.latest_published) AS up_to_date
      FROM (SELECT v.doc_key, max(v.version) AS latest_published
              FROM public.legal_document_versions v
             WHERE v.status = 'published' AND v.effective_at <= now()
             GROUP BY v.doc_key) p
      LEFT JOIN LATERAL (
        SELECT max(a.version) AS accepted_version, max(a.accepted_at) AS accepted_at
          FROM public.legal_acceptances a
         WHERE a.doc_key = p.doc_key AND (a.account_owner_id = v_owner OR a.user_id = v_owner)
      ) acc ON true
  ) d;

  -- ---- programmes -----------------------------------------------------------------------------
  SELECT EXISTS (SELECT 1 FROM public.report_eligible_orgs() e WHERE e.org = v_owner) INTO v_next_report;

  SELECT jsonb_agg(p.obj ORDER BY p.ord) INTO v_programmes FROM (
    SELECT 0 AS ord,
           jsonb_build_object(
             'key', 'report_contribution',
             'label', 'Aggregate statistics programme (State of Home Service Calls)',
             'status', coalesce(s.status, 'not_set'),
             'terms_version', s.terms_version,
             'granted_at', s.granted_at,
             'revoked_at', s.revoked_at,
             'used_in_next_build', v_next_report,
             'events', (SELECT coalesce(jsonb_agg(jsonb_build_object('action', e.action, 'terms_version', e.terms_version,
                                                                    'actor_email', au.email, 'at', e.created_at) ORDER BY e.created_at DESC), '[]'::jsonb)
                          FROM (SELECT * FROM public.report_consent_events x WHERE x.account_owner_id = v_owner ORDER BY x.created_at DESC LIMIT 20) e
                          LEFT JOIN auth.users au ON au.id = e.actor_user_id)
           ) AS obj
      FROM (SELECT 1) one
      LEFT JOIN public.report_contribution_settings s ON s.account_owner_id = v_owner
    UNION ALL
    SELECT 1 + array_position(ARRAY['failure', 'equipment', 'pricing', 'labor', 'parts', 'outcomes'], d.domain),
           jsonb_build_object(
             'key', 'sde:' || d.domain,
             'label', 'Service Data Exchange - ' || d.domain,
             'status', coalesce(c.status, 'not_set'),
             'terms_version', c.terms_version,
             'granted_at', c.granted_at,
             'revoked_at', c.revoked_at,
             'used_in_next_build', coalesce(c.status = 'granted', false),
             'events', (SELECT coalesce(jsonb_agg(jsonb_build_object('action', e.action, 'terms_version', e.terms_version,
                                                                    'actor_email', au.email, 'at', e.created_at) ORDER BY e.created_at DESC), '[]'::jsonb)
                          FROM (SELECT * FROM public.sde_consent_events x WHERE x.user_id = v_owner AND x.domain = d.domain ORDER BY x.created_at DESC LIMIT 20) e
                          LEFT JOIN auth.users au ON au.id = e.actor_id)
           )
      FROM unnest(ARRAY['failure', 'equipment', 'pricing', 'labor', 'parts', 'outcomes']) AS d(domain)
      LEFT JOIN public.sde_consents c ON c.user_id = v_owner AND c.domain = d.domain
  ) p;

  -- ---- cross-tenant flows, evaluated live by the same gate the builders use -------------------
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'flow_key', f.flow_key, 'description', f.description, 'sde_domain', f.sde_domain, 'wording_fit', f.wording_fit,
           'permitted', public.xtl_contributes(v_owner, f.flow_key),
           'reason', CASE WHEN f.sde_domain IS NULL THEN 'no_consent_wording_mapped'
                          WHEN public.xtl_contributes(v_owner, f.flow_key) THEN 'domain_granted'
                          ELSE 'domain_not_granted' END
         ) ORDER BY f.flow_key), '[]'::jsonb) INTO v_flows
    FROM public.cross_tenant_flows f;

  SELECT EXISTS (SELECT 1 FROM public.deletion_requests d
                  WHERE d.user_id = v_owner AND d.request_type = 'full_account'
                    AND d.status IN ('grace_period', 'processing', 'blocked_legal_hold')) INTO v_deleting;

  PERFORM public.log_audit_event(v_owner, 'data_rights_viewed', 'account', v_owner::text,
                                 jsonb_build_object('programmes', jsonb_array_length(v_programmes)));
  RETURN jsonb_build_object(
    'account', v_acct,
    'terms', jsonb_build_object('by_document', v_docs, 'acceptances', v_acceptances),
    'programmes', v_programmes,
    'flows', v_flows,
    'pending_account_deletion', v_deleting,
    'generated_at', now()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_data_rights_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._feedback_assert_staff('data_rights_summary');
  RETURN jsonb_build_object(
    'report_granted', (SELECT count(*) FROM public.report_contribution_settings WHERE status = 'granted'),
    'report_revoked', (SELECT count(*) FROM public.report_contribution_settings WHERE status = 'revoked'),
    'report_used_in_next_build', (SELECT count(*) FROM public.report_eligible_orgs()),
    'report_opt_ins_30d', (SELECT count(*) FROM public.report_consent_events WHERE action = 'granted' AND created_at > now() - interval '30 days'),
    'report_opt_outs_30d', (SELECT count(*) FROM public.report_consent_events WHERE action = 'revoked' AND created_at > now() - interval '30 days'),
    'sde_granted', coalesce((SELECT jsonb_object_agg(domain, n) FROM (SELECT domain, count(*) AS n FROM public.sde_consents WHERE status = 'granted' GROUP BY domain) g), '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.staff_account_data_rights(uuid, text), public.staff_data_rights_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_account_data_rights(uuid, text), public.staff_data_rights_summary() TO authenticated;
