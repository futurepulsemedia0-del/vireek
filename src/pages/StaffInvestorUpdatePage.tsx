/**
 * Staff — /staff/investor-update (wrapped in <StaffRoute>). Builds a DRAFT investor update from the subscription-ledger MRR
 * bridge (staff_growth_mrr_bridge via fetchBridge). Nothing is sent: the page only copies or downloads text on the
 * person's own action. Figures are computed or "not available"; commentary is typed by a person.
 * Template and rules: docs/finance/investor-update-template.md.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useToast } from '@/contexts/ToastContext';
import { fetchBridge } from '@/lib/growth/growthApi';
import type { BridgeRaw } from '@/lib/growth/growthMetrics';
import {
  buildDraft, emptyNarrative, isClosedMonth, periodFromMonth, placeholdersLeft, previousClosedMonth, type UpdateNarrative,
} from '@/lib/investorUpdate';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; bridges: BridgeRaw[]; at: Date };
const FIELD = 'focus-ring min-h-[44px] w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';

const FIELDS: Array<{ key: keyof UpdateNarrative; label: string; rows: number; hint: string }> = [
  { key: 'headline', label: 'Headline', rows: 2, hint: 'One or two sentences, written by you.' },
  { key: 'highlights', label: 'Highlights', rows: 4, hint: 'Each point should cite a row in the figures above.' },
  { key: 'lowlights', label: 'Lowlights and risks', rows: 4, hint: 'Include every "not available" you want to explain.' },
  { key: 'manualFigures', label: 'Cash, runway, team (hand-sourced)', rows: 3, hint: 'Type from finance records. Nothing here is computed.' },
  { key: 'asks', label: 'Asks', rows: 3, hint: 'Introductions, hires, advice.' },
];

export function StaffInvestorUpdatePage() {
  const { toast } = useToast();
  const [month, setMonth] = useState(() => previousClosedMonth(new Date()));
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [narrative, setNarrative] = useState<UpdateNarrative>(emptyNarrative);

  const period = useMemo(() => periodFromMonth(month), [month]);
  const closed = useMemo(() => isClosedMonth(month, new Date()), [month]);

  const fetchData = useCallback(async () => {
    const p = periodFromMonth(month);
    if (!p || !isClosedMonth(month, new Date())) return;
    setLoad({ kind: 'loading' });
    try {
      const bridges = await fetchBridge(new Date(`${p.from}T00:00:00Z`), new Date(`${p.to}T00:00:00Z`));
      setLoad({ kind: 'ready', bridges, at: new Date() });
    } catch {
      setLoad({ kind: 'error' });
    }
  }, [month]);
  useEffect(() => { void fetchData(); }, [fetchData]);

  const draft = useMemo(
    () => (period && load.kind === 'ready' ? buildDraft({ period, bridges: load.bridges, narrative, generatedAt: load.at }) : null),
    [period, load, narrative],
  );
  const left = draft ? placeholdersLeft(draft.markdown) : 0;
  const blocked = draft?.reconciliationFailed ? 'The MRR bridge does not reconcile. Resolve it before copying or downloading.' : undefined;

  const copy = async () => {
    if (!draft) return;
    try { await navigator.clipboard.writeText(draft.markdown); toast('Draft copied. Nothing was sent.', 'success'); }
    catch { toast('Could not copy. Use Download instead.', 'error'); }
  };
  const download = () => {
    if (!draft || !period) return;
    const url = URL.createObjectURL(new Blob([draft.markdown], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `investor-update-${period.month}.md`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6" aria-busy={load.kind === 'loading' && closed}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Investor update (draft)</h1>
          <p className="text-sm text-text-secondary">Platform staff only. Figures come from the subscription ledger or show as &quot;not available&quot;. This page never sends anything. Rules: docs/finance/investor-update-template.md.</p>
        </div>
        <label className="text-sm">
          Month
          <input type="month" value={month} max={previousClosedMonth(new Date())} onChange={(e) => setMonth(e.target.value)} className="focus-ring ml-2 min-h-[44px] rounded-xl border border-border bg-bg-primary px-3" />
        </label>
      </header>

      {!period || !closed ? (
        <Card padding="md" interactive={false} role="alert"><p className="text-sm">Choose a month that has fully ended (UTC). The open month would be a partial period.</p></Card>
      ) : null}
      {period && closed && load.kind === 'loading' && (
        <div role="status" className="flex items-center gap-2 text-text-secondary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading ledger figures…</div>
      )}
      {period && closed && load.kind === 'error' && (
        <Card padding="md" interactive={false} error role="alert">
          <p className="mb-3 text-sm">Could not load the ledger figures. No draft was produced, and nothing was estimated in its place.</p>
          <Button variant="secondary" onClick={() => void fetchData()}>Try again</Button>
        </Card>
      )}

      {draft && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="iu-write" className="space-y-4">
            <h2 id="iu-write" className="text-lg font-semibold">Your words</h2>
            {FIELDS.map((f) => (
              <div key={f.key}>
                <label htmlFor={`iu-${f.key}`} className="mb-1 block text-sm font-medium">{f.label}</label>
                <textarea id={`iu-${f.key}`} rows={f.rows} maxLength={f.key === 'headline' ? 200 : 4000} value={narrative[f.key]} aria-describedby={`iu-${f.key}-h`}
                  onChange={(e) => setNarrative((n) => ({ ...n, [f.key]: e.target.value }))} className={FIELD} />
                <p id={`iu-${f.key}-h`} className="mt-1 text-xs text-text-secondary">{f.hint}</p>
              </div>
            ))}
          </section>
          <section aria-labelledby="iu-preview" className="space-y-3">
            <h2 id="iu-preview" className="text-lg font-semibold">Draft preview</h2>
            <p role="status" className="text-sm text-text-secondary">
              {draft.notAvailableCount} figure(s) not available. {left} section(s) still to write.
            </p>
            {draft.reconciliationFailed && <Card padding="md" interactive={false} error role="alert"><p className="text-sm">{blocked}</p></Card>}
            <textarea readOnly aria-label="Draft text" value={draft.markdown} rows={24} className={`${FIELD} font-mono`} />
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" onClick={() => void copy()} disabled={!!blocked} disabledReason={blocked}>Copy draft</Button>
              <Button variant="secondary" onClick={download} disabled={!!blocked} disabledReason={blocked}><Download className="mr-2 h-4 w-4" aria-hidden />Download .md</Button>
            </div>
            <p className="text-xs text-text-secondary">Before this leaves the company, work through the review checklist in docs/finance/investor-update-template.md (confidentiality and disclosure wording: TODO(counsel)).</p>
          </section>
        </div>
      )}
    </main>
  );
}
