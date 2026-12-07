import { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera, ClipboardCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  RESULT_ITEM_LABEL,
  attachChecklist,
  canManageChecklistTemplates,
  completeChecklist,
  evaluateProgress,
  listChecklistTemplates,
  listJobChecklists,
  photoRequired,
  reopenChecklist,
  saveChecklistAnswers,
  signedPhotoUrls,
  uploadChecklistPhoto,
  validateAnswer,
  type ChecklistTemplate,
  type ItemAnswer,
  type ItemResult,
  type JobChecklist,
} from '@/lib/inspectionChecklists';

const selectClass =
  'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary transition-colors focus-visible:border-accent';

function ChecklistView({ checklist, onChange, canReopen }: { checklist: JobChecklist; onChange: (c: JobChecklist) => void; canReopen: boolean }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const locked = checklist.status === 'completed';
  const progress = useMemo(() => evaluateProgress(checklist.schema, checklist.answers), [checklist.schema, checklist.answers]);

  const allPaths = useMemo(() => Object.values(checklist.answers).flatMap((a) => a.photos ?? []), [checklist.answers]);
  useEffect(() => {
    let alive = true;
    void signedPhotoUrls(allPaths).then((u) => alive && setUrls(u));
    return () => {
      alive = false;
    };
  }, [allPaths]);

  async function send(itemId: string, answer: ItemAnswer | null) {
    setBusyItem(itemId);
    try {
      onChange(await saveChecklistAnswers(checklist.id, { [itemId]: answer }));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save.', 'error');
    } finally {
      setBusyItem(null);
    }
  }

  async function setResult(itemId: string, result: ItemResult) {
    const item = checklist.schema.sections.flatMap((s) => s.items).find((i) => i.id === itemId);
    if (!item) return;
    const prev = checklist.answers[itemId];
    const next: ItemAnswer = { result, note: notes[itemId] ?? prev?.note, photos: prev?.photos ?? [] };
    const problem = validateAnswer(item, next);
    if (problem) return toast(problem, 'error');
    await send(itemId, next);
  }

  async function addPhoto(itemId: string, file: File | undefined) {
    if (!file || !user) return;
    const prev = checklist.answers[itemId];
    if (!prev) return toast('Choose Pass, Fail or N/A first.', 'error');
    setBusyItem(itemId);
    try {
      const path = await uploadChecklistPhoto(user.id, checklist.job_id, itemId, file);
      onChange(await saveChecklistAnswers(checklist.id, { [itemId]: { result: prev.result, note: prev.note, photos: [...(prev.photos ?? []), path] } }));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not add the photo.', 'error');
    } finally {
      setBusyItem(null);
    }
  }

  async function complete() {
    setCompleting(true);
    try {
      onChange(await completeChecklist(checklist.id));
      toast('Checklist completed', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not complete.', 'error');
    } finally {
      setCompleting(false);
    }
  }

  async function reopen() {
    try {
      onChange(await reopenChecklist(checklist.id));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not reopen.', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-text-primary">{checklist.template_name}</p>
        <p className="text-xs text-text-secondary" role="status">
          {progress.answered}/{progress.total} answered · {progress.failed} failed{locked ? ' · Completed' : ''}
        </p>
      </div>

      {checklist.schema.sections.map((section) => (
        <fieldset key={section.id} className="space-y-2" disabled={locked}>
          <legend className="text-xs font-semibold uppercase text-text-secondary">{section.title}</legend>
          {section.items.map((item) => {
            const a = checklist.answers[item.id];
            const needsPhoto = photoRequired(item, a?.result) && (a?.photos?.length ?? 0) === 0;
            const results: ItemResult[] = item.allow_na ? ['pass', 'fail', 'na'] : ['pass', 'fail'];
            return (
              <div key={item.id} className="space-y-2 rounded-lg border border-border p-3">
                <p className="break-words text-sm text-text-primary">{item.label}</p>
                <div role="radiogroup" aria-label={item.label} className="flex flex-wrap gap-2">
                  {results.map((r) => (
                    <Button
                      key={r}
                      type="button"
                      size="sm"
                      variant={a?.result === r ? (r === 'fail' ? 'danger' : 'primary') : 'secondary'}
                      role="radio"
                      aria-checked={a?.result === r}
                      disabled={busyItem === item.id || locked}
                      onClick={() => void setResult(item.id, r)}
                    >
                      {RESULT_ITEM_LABEL[r]}
                    </Button>
                  ))}
                </div>
                {a && (
                  <>
                    <label className="block text-xs text-text-secondary">
                      Note
                      <textarea
                        className={`${selectClass} mt-1`}
                        rows={2}
                        maxLength={500}
                        defaultValue={a.note ?? ''}
                        disabled={locked}
                        onChange={(e) => setNotes((n) => ({ ...n, [item.id]: e.target.value }))}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v !== (a.note ?? '')) void send(item.id, { result: a.result, note: v, photos: a.photos ?? [] });
                        }}
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {(a.photos ?? []).map((p) =>
                        urls[p] ? (
                          <img key={p} src={urls[p]} alt={`Photo for ${item.label}`} className="h-16 w-16 rounded-lg object-cover" />
                        ) : (
                          <span key={p} className="flex h-16 w-16 items-center justify-center rounded-lg bg-bg-tertiary text-text-secondary">
                            <Camera size={16} aria-hidden="true" />
                          </span>
                        ),
                      )}
                      {!locked && (a.photos?.length ?? 0) < 10 && (
                        <label className="focus-within:ring-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs text-text-primary">
                          <Camera size={14} aria-hidden="true" /> Add photo
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="sr-only"
                            onChange={(e) => {
                              void addPhoto(item.id, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                      {needsPhoto && (
                        <span className="text-xs text-danger" role="alert">
                          A photo is required
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </fieldset>
      ))}

      {locked ? (
        canReopen && (
          <Button type="button" variant="secondary" size="sm" onClick={() => void reopen()}>
            Reopen
          </Button>
        )
      ) : (
        <Button type="button" loading={completing} disabled={!progress.complete} disabledReason="Answer every item and add the required photos." onClick={() => void complete()}>
          Complete checklist
        </Button>
      )}
    </div>
  );
}

export function JobInspectionChecklistPanel({ job }: { job: { id: string; service_type?: string | null } }) {
  const { isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = useState<JobChecklist[] | null>(null);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [pick, setPick] = useState('');
  const [attaching, setAttaching] = useState(false);

  const load = useCallback(async () => {
    try {
      const [rows, tpls] = await Promise.all([listJobChecklists(job.id), listChecklistTemplates()]);
      setItems(rows);
      setTemplates(tpls.filter((t) => t.is_active));
    } catch (e) {
      setItems([]);
      toast(e instanceof Error ? e.message : 'Could not load checklists.', 'error');
    }
  }, [job.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const attachedIds = new Set((items ?? []).map((c) => c.template_id));
  const available = templates.filter((t) => !attachedIds.has(t.id));

  async function attach() {
    if (!pick) return;
    setAttaching(true);
    try {
      const row = await attachChecklist(job.id, pick);
      setItems((cur) => (cur && cur.some((c) => c.id === row.id) ? cur : [...(cur ?? []), row]));
      setPick('');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not attach.', 'error');
    } finally {
      setAttaching(false);
    }
  }

  if (items === null) {
    return (
      <p className="flex items-center gap-2 py-2 text-sm text-text-secondary" role="status">
        <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Loading checklists…
      </p>
    );
  }
  if (items.length === 0 && templates.length === 0) return null;

  return (
    <details className="rounded-lg border border-border bg-bg-primary p-3" open={items.some((c) => c.status === 'open')}>
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-text-primary">
        <ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Inspection checklists
        {items.length > 0 && <span className="ml-auto text-xs font-normal text-text-secondary">{items.length} attached</span>}
      </summary>
      <div className="mt-3 space-y-5">
        {items.map((c) => (
          <ChecklistView
            key={c.id}
            checklist={c}
            canReopen={canManageChecklistTemplates(isOwner, permissions)}
            onChange={(next) => setItems((cur) => (cur ?? []).map((x) => (x.id === next.id ? next : x)))}
          />
        ))}
        {available.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-xs text-text-secondary">
              Attach a checklist
              <select className={`${selectClass} mt-1`} value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose a template…</option>
                {available.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" variant="secondary" loading={attaching} disabled={!pick} onClick={() => void attach()}>
              Attach
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}
