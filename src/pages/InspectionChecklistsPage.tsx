import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ClipboardList, Loader2, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  CHECKLIST_TRADES,
  LIMITS,
  PHOTO_RULES,
  PHOTO_RULE_LABEL,
  addItem,
  addSection,
  canManageChecklistTemplates,
  deleteChecklistTemplate,
  emptySchema,
  listChecklistTemplates,
  moveItemInSection,
  moveSectionBy,
  removeItem,
  removeSection,
  saveChecklistTemplate,
  starterSchema,
  updateItem,
  updateSection,
  validateSchema,
  cleanSchemaForSave,
  type ChecklistSchema,
  type ChecklistTemplate,
  type PhotoRule,
} from '@/lib/inspectionChecklists';

const selectClass =
  'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary transition-colors focus-visible:border-accent';

interface Draft {
  id: string | null;
  name: string;
  trade: string;
  description: string;
  isActive: boolean;
  schema: ChecklistSchema;
}

function newDraft(): Draft {
  return { id: null, name: '', trade: '', description: '', isActive: true, schema: emptySchema() };
}

function fromTemplate(t: ChecklistTemplate): Draft {
  return { id: t.id, name: t.name, trade: t.trade ?? '', description: t.description ?? '', isActive: t.is_active, schema: t.schema };
}

export function InspectionChecklistsPage() {
  const { isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const canManage = canManageChecklistTemplates(isOwner, permissions);
  const [templates, setTemplates] = useState<ChecklistTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTemplates(await listChecklistTemplates());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load templates.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const problem = draft
    ? !draft.name.trim()
      ? 'Give the template a name.'
      : validateSchema(cleanSchemaForSave(draft.schema))
    : null;

  async function save() {
    if (!draft || saving || problem) return;
    setSaving(true);
    try {
      const saved = await saveChecklistTemplate({ ...draft });
      toast('Template saved', 'success');
      setDraft(fromTemplate(saved));
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function remove(t: ChecklistTemplate) {
    if (!window.confirm(`Delete “${t.name}”? Jobs that already use it keep their copy.`)) return;
    try {
      await deleteChecklistTemplate(t.id);
      if (draft?.id === t.id) setDraft(null);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not delete.', 'error');
    }
  }

  const setSchema = (schema: ChecklistSchema) => setDraft((d) => (d ? { ...d, schema } : d));

  return (
    <DashboardLayout activeLabel="Inspection Checklists">
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Inspection checklists</h1>
            <p className="text-sm text-text-secondary">
              Build a checklist once, attach it to any job. Results and photos flow into the job’s inspection report.
            </p>
          </div>
          {canManage && !draft && (
            <Button type="button" onClick={() => setDraft(newDraft())}>
              <Plus size={16} aria-hidden="true" /> New template
            </Button>
          )}
        </header>

        {!canManage && (
          <p className="rounded-xl bg-bg-tertiary p-4 text-sm text-text-secondary" role="note">
            You can see the templates below. Only the account owner or a team member who can edit the business profile can change them.
          </p>
        )}

        {error ? (
          <EmptyStateError icon={ClipboardList} title="Could not load templates" description={error} onRetry={() => void load()} />
        ) : templates === null ? (
          <p className="flex items-center gap-2 text-sm text-text-secondary" role="status">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading…
          </p>
        ) : (
          !draft &&
          (templates.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No checklist templates yet"
              description="Create a template with sections, pass/fail items and photo rules."
            />
          ) : (
            <ul className="divide-y divide-border/70 rounded-2xl border border-border">
              {templates.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium text-text-primary">
                      {t.name} {!t.is_active && <span className="ml-2 rounded-full bg-bg-tertiary px-2 py-0.5 text-xs text-text-secondary">Archived</span>}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {CHECKLIST_TRADES.find((x) => x.value === (t.trade ?? ''))?.label ?? t.trade} · {t.schema.sections.length} sections ·{' '}
                      {t.schema.sections.reduce((n, s) => n + s.items.length, 0)} items · v{t.version}
                    </p>
                  </div>
                  {canManage && (
                    <>
                      <Button type="button" variant="secondary" size="sm" onClick={() => setDraft(fromTemplate(t))}>
                        Edit
                      </Button>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Delete ${t.name}`} onClick={() => void remove(t)}>
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          ))
        )}

        {draft && canManage && (
          <section className="space-y-5 rounded-2xl border border-border p-4 sm:p-6" aria-label="Template editor">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Template name" value={draft.name} maxLength={LIMITS.nameLength} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <label className="block text-sm font-medium text-text-primary">
                Trade
                <select className={`${selectClass} mt-1`} value={draft.trade} onChange={(e) => setDraft({ ...draft, trade: e.target.value })}>
                  {CHECKLIST_TRADES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Input label="Description (optional)" value={draft.description} maxLength={LIMITS.descriptionLength} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
              Active (can be attached to jobs)
            </label>

            {draft.schema.sections.map((section, si) => (
              <fieldset key={section.id} className="space-y-3 rounded-xl border border-border p-3">
                <legend className="px-1 text-xs font-semibold uppercase text-text-secondary">Section {si + 1}</legend>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input label="Section title" value={section.title} maxLength={LIMITS.titleLength} onChange={(e) => setSchema(updateSection(draft.schema, section.id, { title: e.target.value }))} />
                  </div>
                  <Button type="button" variant="ghost" size="sm" aria-label="Move section up" disabled={si === 0} onClick={() => setSchema(moveSectionBy(draft.schema, section.id, -1))}>
                    <ArrowUp size={16} aria-hidden="true" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" aria-label="Move section down" disabled={si === draft.schema.sections.length - 1} onClick={() => setSchema(moveSectionBy(draft.schema, section.id, 1))}>
                    <ArrowDown size={16} aria-hidden="true" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" aria-label="Remove section" disabled={draft.schema.sections.length === 1} onClick={() => setSchema(removeSection(draft.schema, section.id))}>
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </div>

                {section.items.map((item, ii) => (
                  <div key={item.id} className="grid gap-2 rounded-lg bg-bg-tertiary p-3 sm:grid-cols-[1fr_auto]">
                    <Input label={`Item ${ii + 1}`} value={item.label} maxLength={LIMITS.labelLength} onChange={(e) => setSchema(updateItem(draft.schema, item.id, { label: e.target.value }))} />
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="text-xs text-text-secondary">
                        Photo
                        <select className={`${selectClass} mt-1`} value={item.photo} onChange={(e) => setSchema(updateItem(draft.schema, item.id, { photo: e.target.value as PhotoRule }))}>
                          {PHOTO_RULES.map((r) => (
                            <option key={r} value={r}>
                              {PHOTO_RULE_LABEL[r]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 pb-2 text-xs text-text-primary">
                        <input type="checkbox" checked={item.allow_na} onChange={(e) => setSchema(updateItem(draft.schema, item.id, { allow_na: e.target.checked }))} />
                        Allow N/A
                      </label>
                      <Button type="button" variant="ghost" size="sm" aria-label="Move item up" disabled={ii === 0} onClick={() => setSchema(moveItemInSection(draft.schema, section.id, item.id, -1))}>
                        <ArrowUp size={16} aria-hidden="true" />
                      </Button>
                      <Button type="button" variant="ghost" size="sm" aria-label="Move item down" disabled={ii === section.items.length - 1} onClick={() => setSchema(moveItemInSection(draft.schema, section.id, item.id, 1))}>
                        <ArrowDown size={16} aria-hidden="true" />
                      </Button>
                      <Button type="button" variant="ghost" size="sm" aria-label="Remove item" disabled={section.items.length === 1} onClick={() => setSchema(removeItem(draft.schema, item.id))}>
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
                <Button type="button" variant="secondary" size="sm" onClick={() => setSchema(addItem(draft.schema, section.id))}>
                  <Plus size={14} aria-hidden="true" /> Add item
                </Button>
              </fieldset>
            ))}

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setSchema(addSection(draft.schema))}>
                <Plus size={14} aria-hidden="true" /> Add section
              </Button>
              {draft.id === null && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setSchema(starterSchema())}>
                  Start from an example
                </Button>
              )}
            </div>

            {problem && (
              <p className="text-sm text-danger" role="alert">
                {problem}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="button" loading={saving} disabled={!!problem} disabledReason={problem ?? undefined} onClick={() => void save()}>
                Save template
              </Button>
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Close
              </Button>
            </div>
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
