/**
 * Manufacturer export + tracking for ONE warranty claim. Reuses the existing claim packet (warranty_claim_packet RPC,
 * which already reads Warranty Intelligence data: equipment.warranty_expires_at and warranty registrations).
 * No manufacturer API is called: none is documented in this repository. The file is downloaded and sent by a person.
 */
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { ChevronDown, FileDown, Pencil, Plus } from 'lucide-react';
import { downloadWarrantyManufacturerPdf } from '@/lib/pdf';
import type { WarrantyClaim } from '@/lib/supabase';
import type { WarrantyClaimPacket } from '@/lib/warrantyClaimRecovery';
import {
  buildCsv, buildExport, buildPdfModel, exportFileName, profilesFor, sha256Hex,
  type ExportProfile,
} from '@/lib/warrantyManufacturerExport';
import {
  FOLLOWUP_KIND_LABELS, addFollowup, deleteProfile, downloadText, exportErrorMessage, fetchPacket, listCustomProfiles, listExports, listFollowups,
  logExport, resolveFollowup, type ExportLogRow, type FollowupKind, type FollowupRow,
} from '@/lib/warrantyManufacturerExportApi';
import { ExportProfileEditor } from './ExportProfileEditor';

const inputClass = 'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-placeholder';
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function ManufacturerExportPanel({ claim }: { claim: WarrantyClaim }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [packet, setPacket] = useState<WarrantyClaimPacket | null>(null);
  const [custom, setCustom] = useState<ExportProfile[]>([]);
  const [history, setHistory] = useState<ExportLogRow[]>([]);
  const [followups, setFollowups] = useState<FollowupRow[]>([]);
  const [profileKey, setProfileKey] = useState('generic_csv_claim');
  const [editor, setEditor] = useState<{ profile: ExportProfile | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fu, setFu] = useState({ kind: 'manufacturer_update' as FollowupKind, status: '', note: '', followUpOn: '' });

  const load = useCallback(async () => {
    setError(null);
    const [p, c, h, f] = await Promise.allSettled([fetchPacket(claim.id), listCustomProfiles(), listExports(claim.id), listFollowups(claim.id)]);
    if (p.status === 'fulfilled') setPacket(p.value); else setError(exportErrorMessage(p.reason));
    if (c.status === 'fulfilled') setCustom(c.value);
    if (h.status === 'fulfilled') setHistory(h.value);
    if (f.status === 'fulfilled') setFollowups(f.value);
    setLoaded(true);
  }, [claim.id]);
  useEffect(() => { if (open && !loaded) void load(); }, [open, loaded, load]);

  const profiles = useMemo(() => profilesFor(claim.manufacturer, custom), [claim.manufacturer, custom]);
  const profile = profiles.find((p) => p.key === profileKey) ?? profiles[0]!;
  const built = useMemo(() => buildExport(profile, claim, packet), [profile, claim, packet]);

  async function doExport() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fileName = exportFileName(profile, claim);
      let sha: string;
      if (profile.format === 'csv') {
        const { csv } = buildCsv(profile, claim, packet);
        sha = await sha256Hex(csv);
        downloadText(fileName, csv, 'text/csv;charset=utf-8');
      } else {
        sha = await downloadWarrantyManufacturerPdf(buildPdfModel(profile, claim, packet), fileName);
      }
      try {
        await logExport({ claimId: claim.id, profile, fileName, sha256: sha, rowCount: built.rows.length, missing: built.missing.map((m) => m.source) });
        setHistory(await listExports(claim.id));
        setNotice('File downloaded and recorded in the export history.');
      } catch (e) {
        setNotice(`File downloaded, but it could not be recorded: ${exportErrorMessage(e)}`);
      }
    } catch (e) {
      setError(exportErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submitFollowup() {
    setBusy(true);
    setError(null);
    try {
      await addFollowup({ claimId: claim.id, kind: fu.kind, status: fu.status.trim(), note: fu.note.trim(), occurredOn: today(), followUpOn: fu.followUpOn });
      setFu({ kind: 'manufacturer_update', status: '', note: '', followUpOn: '' });
      setFollowups(await listFollowups(claim.id));
    } catch (e) {
      setError(exportErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const dueCount = followups.filter((f) => !f.resolved_at && f.follow_up_on && f.follow_up_on <= today()).length;

  return (
    <div className="mt-3 border-t border-border pt-3">
      <button type="button" aria-expanded={open} aria-controls={`${uid}-body`} onClick={() => setOpen((o) => !o)}
        className="focus-ring flex min-h-[44px] w-full items-center justify-between rounded-lg text-left text-sm font-medium text-text-primary">
        <span>Manufacturer export and follow-up{dueCount > 0 ? ` · ${dueCount} due` : ''}</span>
        <ChevronDown size={16} aria-hidden className={open ? 'rotate-180' : ''} />
      </button>

      {open && (
        <div id={`${uid}-body`} className="space-y-5 pt-2">
          <div aria-live="polite">
            {error && <p role="alert" className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{error}</p>}
            {notice && <p role="status" className="rounded-lg bg-success-subtle p-2 text-sm text-success">{notice}</p>}
          </div>
          {!loaded ? <p className="text-sm text-text-secondary">Loading…</p> : (
            <>
              <section aria-label="Export">
                <label className="block text-sm text-text-primary">Format
                  <select className={`${inputClass} mt-1`} value={profile.key} onChange={(e) => setProfileKey(e.target.value)}>
                    {profiles.map((p) => <option key={p.key} value={p.key}>{p.label}{p.builtin ? '' : ' (yours)'}</option>)}
                  </select>
                </label>
                <p className="mt-2 text-xs text-text-secondary">
                  {profile.builtin
                    ? 'Vireek\u2019s generic layout. It is not any manufacturer\u2019s own form: compare it with the manufacturer\u2019s claim form before sending.'
                    : `Columns copied from: ${profile.specReference ?? ''}`}
                </p>
                {built.missing.length > 0 && (
                  <p role="status" className="mt-2 rounded-lg border border-warning/40 bg-warning-subtle p-2 text-sm text-text-primary">
                    Missing required details: {built.missing.map((m) => m.header).join(', ')}. You can still export; the gaps are recorded.
                  </p>
                )}
                {built.truncated && <p className="mt-2 text-sm text-warning">Only the first 500 part lines are exported.</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !packet} onClick={() => void doExport()}
                    className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-on-accent disabled:opacity-50">
                    <FileDown size={16} aria-hidden />Download {profile.format.toUpperCase()}
                  </button>
                  <button type="button" onClick={() => setEditor({ profile: null })}
                    className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm text-text-primary">
                    <Plus size={16} aria-hidden />Add manufacturer format
                  </button>
                  {!profile.builtin && (
                    <>
                      <button type="button" onClick={() => setEditor({ profile })} aria-label={`Edit ${profile.label}`}
                        className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm text-text-primary"><Pencil size={16} aria-hidden />Edit</button>
                      <button type="button" aria-label={`Delete ${profile.label}`}
                        onClick={() => { if (profile.id && window.confirm(`Delete the format "${profile.label}"? Past export history is kept.`)) void deleteProfile(profile.id).then(load).catch((e) => setError(exportErrorMessage(e))); }}
                        className="focus-ring min-h-[44px] rounded-xl border border-border px-4 text-sm text-danger">Delete</button>
                    </>
                  )}
                </div>
                {history.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs text-text-secondary" aria-label="Export history">
                    {history.map((h) => (
                      <li key={h.id}>{new Date(h.created_at).toLocaleString()} · {h.profile_label} · {h.format.toUpperCase()} · {h.row_count} row{h.row_count === 1 ? '' : 's'}{h.missing_required.length ? ' · incomplete' : ''}</li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Follow-up">
                <h3 className="text-sm font-semibold text-text-primary">Manufacturer follow-up</h3>
                <p className="text-xs text-text-secondary">Record what the manufacturer tells you. This does not change the claim&apos;s own status.</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="text-sm text-text-primary">Entry
                    <select className={`${inputClass} mt-1`} value={fu.kind} onChange={(e) => setFu((s) => ({ ...s, kind: e.target.value as FollowupKind }))}>
                      {(Object.keys(FOLLOWUP_KIND_LABELS) as FollowupKind[]).map((k) => <option key={k} value={k}>{FOLLOWUP_KIND_LABELS[k]}</option>)}
                    </select>
                  </label>
                  <label className="text-sm text-text-primary">Status as the manufacturer states it
                    <input className={`${inputClass} mt-1`} maxLength={120} value={fu.status} onChange={(e) => setFu((s) => ({ ...s, status: e.target.value }))} />
                  </label>
                  <label className="text-sm text-text-primary sm:col-span-2">Note
                    <textarea className={`${inputClass} mt-1`} rows={2} maxLength={1000} value={fu.note} onChange={(e) => setFu((s) => ({ ...s, note: e.target.value }))} />
                  </label>
                  <label className="text-sm text-text-primary">Follow up on
                    <input type="date" className={`${inputClass} mt-1`} min={today()} value={fu.followUpOn} onChange={(e) => setFu((s) => ({ ...s, followUpOn: e.target.value }))} />
                  </label>
                  <div className="flex items-end">
                    <button type="button" disabled={busy || (!fu.status.trim() && !fu.note.trim() && !fu.followUpOn)} onClick={() => void submitFollowup()}
                      className="focus-ring min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary disabled:opacity-50">Add entry</button>
                  </div>
                </div>
                {followups.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {followups.map((f) => {
                      const due = !f.resolved_at && f.follow_up_on !== null && f.follow_up_on <= today();
                      return (
                        <li key={f.id} className={`rounded-xl border p-3 text-sm ${due ? 'border-warning/50 bg-warning-subtle' : 'border-border bg-bg-primary'}`}>
                          <p className="font-medium text-text-primary">{FOLLOWUP_KIND_LABELS[f.kind]} <span className="font-normal text-text-secondary">· {f.occurred_on}</span></p>
                          {f.manufacturer_status && <p className="text-text-primary">Status: {f.manufacturer_status}</p>}
                          {f.note && <p className="whitespace-pre-wrap text-text-secondary">{f.note}</p>}
                          {f.follow_up_on && !f.resolved_at && <p className="text-text-secondary">{due ? 'Follow up was due ' : 'Follow up on '}{f.follow_up_on}</p>}
                          {f.follow_up_on && !f.resolved_at && (
                            <button type="button" onClick={() => void resolveFollowup(f.id).then(async () => setFollowups(await listFollowups(claim.id))).catch((e) => setError(exportErrorMessage(e)))}
                              className="focus-ring mt-2 min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary">Mark done</button>
                          )}
                          {f.resolved_at && <p className="text-xs text-text-secondary">Done {new Date(f.resolved_at).toLocaleDateString()}</p>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {editor && (
        <ExportProfileEditor initial={editor.profile} defaultManufacturer={claim.manufacturer ?? undefined}
          onClose={() => setEditor(null)} onSaved={() => { setEditor(null); void load(); }} />
      )}
    </div>
  );
}
