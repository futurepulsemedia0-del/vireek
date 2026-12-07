import { useCallback, useEffect, useState } from 'react';
import { FlaskConical, Loader2, RefreshCw, Save } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/contexts/ToastContext';
import {
  FACTOR_KEYS,
  getScoringConfig,
  runBacktest,
  saveScoringConfig,
  scoreLeads,
  type BacktestResponse,
  type FactorKey,
  type ScoringConfig,
} from '@/lib/leadScoringApi';

const LABEL: Record<FactorKey, string> = {
  source: 'Lead source',
  response_time: 'Response time',
  trade: 'Trade / service',
  job_value: 'Job value',
  location_fit: 'Location fit',
  repeat_customer: 'Repeat customer',
};
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);

export function LeadScoringPage() {
  const { toast } = useToast();
  const [cfg, setCfg] = useState<ScoringConfig | null>(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [bt, setBt] = useState<BacktestResponse | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    getScoringConfig()
      .then((r) => { setCfg(r.config); setSaved(JSON.stringify(r.config)); })
      .catch((e) => { setDenied(true); toast(e instanceof Error ? e.message : 'Could not load settings.', 'error'); });
  }, [toast]);

  const run = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong.', 'error'); } finally { setBusy(null); }
  }, [toast]);

  const dirty = cfg !== null && JSON.stringify(cfg) !== saved;
  const setWeight = (k: FactorKey, v: number) => cfg && setCfg({ ...cfg, weights: { ...cfg.weights, [k]: Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0)) } });
  const total = cfg ? FACTOR_KEYS.reduce((s, k) => s + cfg.weights[k], 0) : 0;

  return (
    <DashboardLayout activeLabel="Lead Scoring">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold text-text-primary">Lead scoring</h1>
          <p className="mt-1 text-sm text-text-secondary">Every score is the weighted sum of six factors, with a reason for each. Weights are relative — they’re rescaled to 100.</p>
        </header>

        {denied && <p role="alert" className="text-sm text-danger">Only the account owner or team managers can change lead scoring.</p>}

        {cfg && (
          <Card className="space-y-4 p-5 sm:p-6">
            <h2 className="text-base font-semibold text-text-primary">Weights</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {FACTOR_KEYS.map((k) => (
                <Input key={k} label={`${LABEL[k]} (0–100)`} type="number" inputMode="numeric" min={0} max={100} value={cfg.weights[k]}
                  helperText={total ? `${Math.round((cfg.weights[k] / total) * 100)}% of the score` : undefined}
                  onChange={(e) => setWeight(k, Number(e.target.value))} />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!dirty || total === 0 || busy !== null}
                onClick={() => run('save', async () => { const r = await saveScoringConfig(cfg); setCfg(r.config); setSaved(JSON.stringify(r.config)); toast('Weights saved. Rescore to apply them.', 'success'); })}>
                {busy === 'save' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />} Save weights
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={dirty || busy !== null}
                onClick={() => run('score', async () => { const r = await scoreLeads(); toast(`Rescored ${r.scored} leads.`, 'success'); })}>
                {busy === 'score' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} Rescore recent leads
              </Button>
            </div>
            {dirty && <p className="text-xs text-text-secondary">Save before rescoring. Backtest below uses these unsaved weights, so you can compare first.</p>}
          </Card>
        )}

        {cfg && (
          <Card className="space-y-4 p-5 sm:p-6">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-text-primary"><FlaskConical size={18} aria-hidden="true" /> Backtest on your history</h2>
              <p className="mt-1 text-sm text-text-secondary">Scores your settled leads and checks whether won leads ranked above lost ones. Nothing is saved.</p>
            </div>
            <Button type="button" size="sm" disabled={busy !== null} onClick={() => run('bt', async () => setBt(await runBacktest(cfg)))}>
              {busy === 'bt' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <FlaskConical size={16} aria-hidden="true" />} Run backtest
            </Button>

            {bt && (
              <div className="space-y-4" aria-live="polite">
                {bt.report.warnings.map((w) => <p key={w} className="rounded-xl bg-warning-subtle px-4 py-2 text-sm text-warning">{w}</p>)}
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ['Settled leads', String(bt.report.n)],
                    ['Win rate', pct(bt.report.baseRate)],
                    ['AUC', bt.report.auc === null ? '—' : bt.report.auc.toFixed(3)],
                    ['AUC 95% range', bt.report.aucCI ? `${bt.report.aucCI[0].toFixed(2)}–${bt.report.aucCI[1].toFixed(2)}` : '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-xl border border-border p-3"><dt className="text-xs text-text-secondary">{k}</dt><dd className="text-lg font-semibold tabular-nums text-text-primary">{v}</dd></div>
                  ))}
                </dl>
                <p className="text-xs text-text-secondary">AUC 0.5 = no better than chance, 1.0 = every win ranked above every loss. {bt.excludedStillOpen} young open leads excluded. {bt.definition}</p>

                <table className="w-full text-left text-sm">
                  <caption className="mb-1 text-left text-xs font-semibold text-text-secondary">Win rate by grade</caption>
                  <thead><tr className="text-xs text-text-secondary"><th scope="col" className="py-1">Grade</th><th scope="col">Leads</th><th scope="col">Won</th><th scope="col">Win rate</th></tr></thead>
                  <tbody>{(['hot', 'warm', 'cold'] as const).map((g) => (
                    <tr key={g} className="border-t border-border"><th scope="row" className="py-1.5 font-medium capitalize">{g}</th><td>{bt.report.byGrade[g].n}</td><td>{bt.report.byGrade[g].wins}</td><td>{pct(bt.report.byGrade[g].winRate)}</td></tr>
                  ))}</tbody>
                </table>
                <p className="text-sm text-text-primary">Top quarter of scores: {pct(bt.report.topQuartile.winRate)} win rate{bt.report.topQuartile.liftVsRest ? ` (${bt.report.topQuartile.liftVsRest}× the rest)` : ''}.</p>

                <table className="w-full text-left text-sm">
                  <caption className="mb-1 text-left text-xs font-semibold text-text-secondary">What each factor adds (AUC lost when it’s removed; negative = it hurts)</caption>
                  <tbody>{bt.report.ablation.map((a) => (
                    <tr key={a.factor} className="border-t border-border"><th scope="row" className="py-1.5 font-medium">{LABEL[a.factor]}</th><td className="tabular-nums">{a.delta === null ? '—' : (a.delta >= 0 ? '+' : '') + a.delta.toFixed(3)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
