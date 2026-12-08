import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import { publishProblems, saveProblems, type PostIncidentDraft } from '@/lib/postIncidentDraft';

// Staff-only editor for the public post-incident summaries. Mounted in /staff/reliability.
// All writes go through staff_save_postmortem / staff_publish_postmortem (they re-check is_vireek_staff and enforce
// the rules in the database); this component only makes the rules visible before the click.

interface Row {
  incident_id: string;
  title: string;
  impact: 'minor' | 'major';
  component_id: string;
  incident_status: string;
  started_at: string;
  resolved_at: string | null;
  pm_status: 'draft' | 'published' | null;
  summary: string | null;
  root_cause: string | null;
  customer_impact: string | null;
  follow_ups: string | null;
  updated_by: string | null;
}

const EMPTY: PostIncidentDraft = { summary: '', rootCause: '', customerImpact: '', followUps: '' };
const toDraft = (r: Row): PostIncidentDraft => ({ summary: r.summary ?? '', rootCause: r.root_cause ?? '', customerImpact: r.customer_impact ?? '', followUps: r.follow_ups ?? '' });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function PostIncidentEditor() {
  const [rows, setRows] = useState<Row[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PostIncidentDraft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [{ data, error: err }, { data: auth }] = await Promise.all([
      supabase.rpc('staff_list_postmortem_candidates', { p_limit: 50 }),
      supabase.auth.getUser(),
    ]);
    if (err) setError('Could not load incidents.');
    else setRows((data ?? []) as Row[]);
    setMe(auth.user?.id ?? null);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selected = useMemo(() => rows.find((r) => r.incident_id === selectedId) ?? null, [rows, selectedId]);
  useEffect(() => { setDraft(selected ? toDraft(selected) : EMPTY); setNotice(null); }, [selected]);

  const save = saveProblems(draft);
  const publish = selected ? publishProblems(draft, { status: selected.incident_status, impact: selected.impact }, selected.updated_by === me) : [];
  const dirty = selected ? JSON.stringify(draft) !== JSON.stringify(toDraft(selected)) : false;

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true);
    setNotice(null);
    const { error: err } = await fn();
    setBusy(false);
    if (err) { setNotice(`Not done: ${err.message}`); return; }
    setNotice(ok);
    await load();
  }

  const onSave = () => selected && run(() => supabase.rpc('staff_save_postmortem', {
    p_incident: selected.incident_id, p_summary: draft.summary, p_root_cause: draft.rootCause, p_customer_impact: draft.customerImpact, p_follow_ups: draft.followUps,
  }), 'Saved as draft. It is not public.');
  const onPublish = (on: boolean) => selected && run(() => supabase.rpc('staff_publish_postmortem', { p_incident: selected.incident_id, p_publish: on }), on ? 'Published on the status page.' : 'Unpublished. It is a draft again.');

  return (
    <section aria-labelledby="pie-heading" className="rounded-2xl border border-border bg-bg-secondary p-6">
      <h2 id="pie-heading" className="text-lg font-semibold text-text-primary">Post-incident summaries (public)</h2>
      <p className="mt-1 text-sm text-text-secondary">
        Shown on the public status page once published. Write for customers: no names, emails, ids, phone numbers or links.
        Editing a published summary takes it offline until you publish again.
      </p>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      {loading && <p className="mt-4 text-sm text-text-secondary">Loading…</p>}
      {!loading && !error && rows.length === 0 && <p className="mt-4 text-sm text-text-secondary">No incidents in the last 180 days.</p>}

      {rows.length > 0 && (
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <ul className="max-h-96 space-y-2 overflow-auto" aria-label="Incidents">
            {rows.map((r) => (
              <li key={r.incident_id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(r.incident_id)}
                  aria-pressed={r.incident_id === selectedId}
                  className={`focus-ring w-full rounded-xl border px-3 py-2 text-start text-sm ${r.incident_id === selectedId ? 'border-accent bg-accent/10' : 'border-border bg-bg-primary'}`}
                >
                  <span className="block font-medium text-text-primary">{r.title}</span>
                  <span className="block text-xs text-text-secondary">
                    {day(r.started_at)} · {r.impact} · {r.incident_status} · {r.pm_status === 'published' ? 'summary published' : r.pm_status === 'draft' ? 'draft' : 'no summary'}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {selected ? (
            <div className="space-y-4">
              <Textarea label="What happened" rows={3} value={draft.summary} maxLength={1500} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
              <Textarea label="Why it happened" rows={3} value={draft.rootCause} maxLength={2000} onChange={(e) => setDraft({ ...draft, rootCause: e.target.value })} />
              <Textarea label="Who was affected and how" rows={2} value={draft.customerImpact} maxLength={1500} onChange={(e) => setDraft({ ...draft, customerImpact: e.target.value })} />
              <Textarea label="What we are changing (optional)" rows={2} value={draft.followUps} maxLength={2000} onChange={(e) => setDraft({ ...draft, followUps: e.target.value })} />

              {selected.pm_status !== 'published' && publish.length > 0 && selected.pm_status !== null && (
                <ul className="list-disc ps-5 text-xs text-text-secondary" aria-label="Before you can publish">
                  {publish.map((p) => <li key={p}>{p}</li>)}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="secondary" onClick={onSave} disabled={busy || save.length > 0 || !dirty}>Save draft</Button>
                <Button onClick={() => onPublish(true)} disabled={busy || dirty || selected.pm_status !== 'draft' || publish.length > 0}>Publish</Button>
                {selected.pm_status === 'published' && <Button variant="secondary" onClick={() => onPublish(false)} disabled={busy}>Unpublish</Button>}
              </div>
              {dirty && <p className="text-xs text-text-secondary">Save the draft before publishing.</p>}
              {notice && <p role="status" className="text-sm text-text-primary">{notice}</p>}
            </div>
          ) : (
            <p className="text-sm text-text-secondary">Pick an incident to write or review its summary.</p>
          )}
        </div>
      )}
    </section>
  );
}
