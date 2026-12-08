import { useMemo, useRef, useState } from 'react';
import { FlaskConical, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { ResearchInsightFormPanel } from '@/components/staff/ResearchInsightFormPanel';
import { ResearchRecruitingTab } from '@/components/staff/ResearchRecruitingTab';
import { ErrorState, Pill, SelectField, Stat, formatDate, useLoader } from '@/components/vehicles/shared';
import { useToast } from '@/contexts/ToastContext';
import { deleteInsight, listInsights } from '@/lib/researchInsightsApi';
import {
  CONFIDENCE_LABEL, DECISION_LABEL, EMPTY_FILTERS, EVIDENCE_LABEL, INSIGHT_KINDS, INSIGHT_STATUSES, KIND_LABEL, OUTCOME_LABEL, SEVERITIES, SEVERITY_LABEL,
  SEVERITY_TONE, SOURCE_LABEL, STATUS_LABEL, STATUS_TONE, describeObserved, facetCounts, filterInsights, summariseInsights,
  type InsightFilters, type ResearchInsight,
} from '@/lib/researchInsights';
import { useSEO } from '@/lib/seo';

function SEO() {
  useSEO({
    title: 'User Research — Staff',
    description: 'Internal: research insights repository and recruiting consent.',
    canonical: 'https://vireek.com/staff/research',
  });
  return null;
}

type Tab = 'insights' | 'recruiting';
type FormState = null | { mode: 'create' } | { mode: 'edit'; insight: ResearchInsight };

const TABS: { id: Tab; label: string }[] = [
  { id: 'insights', label: 'Insights' },
  { id: 'recruiting', label: 'Recruiting consent' },
];

export function ResearchInsightsPage() {
  const { toast } = useToast();
  const insights = useLoader(listInsights, 'research-insights');
  const [tab, setTab] = useState<Tab>('insights');
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ insights: null, recruiting: null });

  const [formState, setFormState] = useState<FormState>(null);
  const [filters, setFilters] = useState<InsightFilters>(EMPTY_FILTERS);
  const [pendingDelete, setPendingDelete] = useState<ResearchInsight | null>(null);

  const rows = useMemo(() => insights.data ?? [], [insights.data]);
  const summary = useMemo(() => summariseInsights(rows), [rows]);
  const visible = useMemo(() => filterInsights(rows, filters), [rows, filters]);
  const tagFacets = useMemo(() => facetCounts(rows, 'tags'), [rows]);
  const areaFacets = useMemo(() => facetCounts(rows, 'feature_areas'), [rows]);
  const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  const setFilter = <K extends keyof InsightFilters>(k: K, v: InsightFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));
  const onSaved = () => { setFormState(null); void insights.reload(); };

  // Roving tabindex: arrow keys move between tabs, as in the WAI-ARIA tabs pattern.
  const onTabKey = (e: React.KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (index + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    const target = TABS[next]!.id;
    setTab(target);
    tabRefs.current[target]?.focus();
  };

  const onDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      await deleteInsight(target.id);
      toast('Insight deleted.', 'success');
      await insights.reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete the insight.', 'error');
    }
  };

  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary px-6 pb-20 pt-28">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FlaskConical className="text-accent" size={22} aria-hidden="true" />
              <h1 className="text-2xl font-bold tracking-tight text-text-primary">User Research</h1>
            </div>
            {tab === 'insights' && <Button size="sm" onClick={() => setFormState({ mode: 'create' })} disabled={formState?.mode === 'create'}><Plus size={16} /> New insight</Button>}
          </div>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            What research has taught us, searchable by tag and product area, and which accounts agreed to be contacted. Pseudonyms only: no names, emails or phone numbers. Process: <code className="text-xs">docs/research/user-research-program.md</code>.
          </p>

          <div role="tablist" aria-label="Research sections" className="mt-6 flex gap-1 border-b border-border">
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => { tabRefs.current[t.id] = el; }}
                type="button"
                role="tab"
                id={`research-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`research-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={`focus-ring -mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${tab === t.id ? 'border-accent text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'recruiting' ? (
            <div role="tabpanel" id="research-panel-recruiting" aria-labelledby="research-tab-recruiting" className="mt-6">
              <ResearchRecruitingTab />
            </div>
          ) : (
            <div role="tabpanel" id="research-panel-insights" aria-labelledby="research-tab-insights" className="mt-6">
              {formState && (
                <div className="mb-6">
                  <ResearchInsightFormPanel
                    key={formState.mode === 'edit' ? formState.insight.id : 'new'}
                    insight={formState.mode === 'edit' ? formState.insight : null}
                    onSaved={onSaved}
                    onCancel={() => setFormState(null)}
                  />
                </div>
              )}

              {insights.loading && !insights.data ? (
                <SkeletonCardList count={3} rows={3} />
              ) : insights.error && !insights.data ? (
                <ErrorState message={insights.error} onRetry={insights.reload} />
              ) : rows.length === 0 ? (
                formState ? null : <EmptyState icon={FlaskConical} title="No insights yet" description="After each session, record what you learned within a day: what happened, how sure you are, and what we will do about it." action={{ label: 'New insight', onClick: () => setFormState({ mode: 'create' }) }} />
              ) : (
                <>
                  {insights.error && (
                    <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                      <span>Couldn't refresh: {insights.error}</span>
                      <Button size="sm" variant="ghost" onClick={insights.reload}>Retry</Button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <Stat label="Insights" value={summary.total} hint={`${summary.findings} findings`} />
                    <Stat label="To triage" value={summary.untriaged} tone={summary.untriaged > 0 ? 'info' : 'neutral'} hint="Status “New”" />
                    <Stat label="Urgent and open" value={summary.urgentOpen} tone={summary.urgentOpen > 0 ? 'warning' : 'neutral'} hint="S0 and S1 not yet shipped" />
                    <Stat label="Untested hypotheses" value={summary.untestedHypotheses} />
                  </div>

                  <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="sm:col-span-2 lg:col-span-3"><Input label="Search" icon={Search} placeholder="Title, summary, tag, source" value={filters.search} onChange={(e) => setFilter('search', e.target.value)} /></div>
                    <SelectField label="Kind" value={filters.kind} onChange={(e) => setFilter('kind', e.target.value as InsightFilters['kind'])}>
                      <option value="all">All kinds</option>
                      {INSIGHT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                    </SelectField>
                    <SelectField label="Status" value={filters.status} onChange={(e) => setFilter('status', e.target.value as InsightFilters['status'])}>
                      <option value="all">All statuses</option>
                      <option value="open">Open (not shipped)</option>
                      {INSIGHT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </SelectField>
                    <SelectField label="Severity" value={filters.severity} onChange={(e) => setFilter('severity', e.target.value as InsightFilters['severity'])}>
                      <option value="all">Any severity</option>
                      {SEVERITIES.map((s) => <option key={s} value={s}>{SEVERITY_LABEL[s]}</option>)}
                    </SelectField>
                    <SelectField label="Tag" value={filters.tag} onChange={(e) => setFilter('tag', e.target.value)}>
                      <option value="">Any tag</option>
                      {tagFacets.map((t) => <option key={t.value} value={t.value}>{t.value} ({t.count})</option>)}
                    </SelectField>
                    <SelectField label="Feature area" value={filters.area} onChange={(e) => setFilter('area', e.target.value)}>
                      <option value="">Any area</option>
                      {areaFacets.map((a) => <option key={a.value} value={a.value}>{a.value} ({a.count})</option>)}
                    </SelectField>
                  </div>

                  <p className="mt-4 text-xs text-text-secondary" role="status">{visible.length} of {rows.length} insight{rows.length === 1 ? '' : 's'}{filtered ? ' match' : ''}</p>

                  <div className="mt-2">
                    {visible.length === 0 ? (
                      <EmptyState icon={Search} title="No insights match" description="Try different filters." action={{ label: 'Clear filters', onClick: () => setFilters(EMPTY_FILTERS) }} />
                    ) : (
                      <ul className="space-y-4">
                        {visible.map((i) => {
                          const observed = describeObserved(i);
                          return (
                            <li key={i.id} className="rounded-2xl border border-border bg-bg-secondary p-4 sm:p-5">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="break-words text-base font-semibold text-text-primary">{i.title}</h2>
                                    <Pill tone={i.kind === 'finding' ? 'info' : 'neutral'}>{KIND_LABEL[i.kind]}</Pill>
                                    {i.severity && <Pill tone={SEVERITY_TONE[i.severity]}>{SEVERITY_LABEL[i.severity]}</Pill>}
                                    <Pill tone={STATUS_TONE[i.status]}>{STATUS_LABEL[i.status]}</Pill>
                                  </div>
                                  <p className="mt-0.5 text-xs text-text-secondary">
                                    {SOURCE_LABEL[i.source_type]}{i.source_ref ? ` · ${i.source_ref}` : ''} · {EVIDENCE_LABEL[i.evidence_type]} · {CONFIDENCE_LABEL[i.confidence]}
                                    {observed ? ` · ${observed}` : ''} · recorded {formatDate(i.created_at.slice(0, 10))}
                                  </p>
                                </div>
                                <div className="flex gap-2">
                                  <Button size="sm" variant="ghost" onClick={() => { setFormState({ mode: 'edit', insight: i }); window.scrollTo?.({ top: 0 }); }}><Pencil size={16} /> Edit</Button>
                                  <Button size="sm" variant="ghost" onClick={() => setPendingDelete(i)} aria-label={`Delete ${i.title}`}><Trash2 size={16} /></Button>
                                </div>
                              </div>

                              <p className="mt-3 whitespace-pre-line break-words text-sm text-text-primary">{i.summary}</p>
                              {i.evidence && <p className="mt-2 whitespace-pre-line break-words text-sm text-text-secondary">{i.evidence}</p>}
                              {i.quote && (
                                <blockquote className="mt-3 border-s-2 border-accent ps-3 text-sm italic text-text-primary">
                                  “{i.quote}”{i.participant_ref ? <span className="ms-2 not-italic text-xs text-text-secondary">— {i.participant_ref}</span> : null}
                                </blockquote>
                              )}
                              {(i.hypothesis_outcome || i.decision) && (
                                <p className="mt-3 text-xs text-text-secondary">
                                  {i.hypothesis_outcome ? `Outcome: ${OUTCOME_LABEL[i.hypothesis_outcome]}` : ''}
                                  {i.hypothesis_outcome && i.decision ? ' · ' : ''}
                                  {i.decision ? `Decision: ${DECISION_LABEL[i.decision]}${i.decision_reason ? ` — ${i.decision_reason}` : ''}` : ''}
                                </p>
                              )}
                              {(i.tags.length > 0 || i.feature_areas.length > 0) && (
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                  {i.feature_areas.map((a) => (
                                    <button key={`a:${a}`} type="button" onClick={() => setFilter('area', a)} className="focus-ring rounded-full" aria-label={`Filter by feature area ${a}`}><Pill tone="info">{a}</Pill></button>
                                  ))}
                                  {i.tags.map((t) => (
                                    <button key={`t:${t}`} type="button" onClick={() => setFilter('tag', t)} className="focus-ring rounded-full" aria-label={`Filter by tag ${t}`}><Pill tone="neutral">#{t}</Pill></button>
                                  ))}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </main>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this insight?"
        description="Use this when a participant withdraws or an insight was recorded by mistake. The history keeps only that a row was deleted, never its content. This cannot be undone."
        confirmLabel="Delete insight"
        onConfirm={onDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
