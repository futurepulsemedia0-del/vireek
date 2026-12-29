import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { useToast } from '@/contexts/ToastContext';
import { deleteEntry, listEntries, loadTemplate, saveEntry } from '@/lib/qualityBoard/api';
import { COLUMNS, COPY } from '@/lib/qualityBoard/copy';
import { PRIORITIES, STATUSES, WEIGHTS, contrast, scorecard, toMarkdown, type Data, type Entry, type Kind } from '@/lib/qualityBoard/model';

const TABS = { sc: ['score'], ev: ['event', 'metric', 'ab'], adrTab: ['adr'], pm: ['premortem', 'excluded'], pl: ['file', 'phase', 'api', 'test'] } satisfies Record<string, Kind[]>;
type Tab = keyof typeof TABS;
type Text = (typeof COPY)['en'];

const PAIRS = [
  ['text-primary', 'bg-primary'], ['text-secondary', 'bg-primary'], ['text-muted', 'bg-primary'], ['text-muted', 'bg-secondary'],
  ['success-text', 'success-subtle'], ['danger-text', 'danger-subtle'], ['warning-text', 'warning-subtle'], ['text-primary', 'bg-tertiary'],
] as const;

const card = 'mb-4 rounded-surface border border-border bg-bg-secondary p-4';
const field = 'min-h-touch w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';
const badge: Record<string, string> = {
  PASS: 'bg-success-subtle text-success', FAIL: 'bg-danger-subtle text-danger',
  NOTRUN: 'bg-warning-subtle text-warning', DEFERRED: 'bg-warning-subtle text-warning',
};
const statusLabel = (s: string) => (s === 'NOTRUN' ? 'NOT RUN' : s);

function options(column: string, t: Text): [string, string][] | null {
  if (column === 'domain') return Object.keys(WEIGHTS).map((d) => [d, t[d as keyof typeof WEIGHTS]]);
  if (column === 'priority') return PRIORITIES.map((p) => [p, p]);
  if (column === 'status') return STATUSES.map((s) => [s, statusLabel(s)]);
  return null;
}

function Section({ kind, rows, t, onSave, onDelete }: {
  kind: Kind; rows: Entry[]; t: Text;
  onSave: (kind: Kind, data: Data, id?: string) => Promise<boolean>; onDelete: (id: string) => Promise<boolean>;
}) {
  const columns = COLUMNS[kind];
  const blank = (): Data => Object.fromEntries(columns.map((c) => [c, options(c, t)?.[0]?.[0] ?? '']));
  const [draft, setDraft] = useState<{ id?: string; data: Data } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (c: string) => t.cols[c as keyof Text['cols']];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    if (await onSave(kind, draft.data, draft.id)) setDraft(null);
    setBusy(false);
  }

  return (
    <section className={card} aria-label={t.sections[kind]}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-text-primary">{t.sections[kind]}</h2>
        <Button size="sm" variant="secondary" onClick={() => setDraft({ data: blank() })}>{t.add}</Button>
      </div>
      {draft && (
        <form onSubmit={(e) => void submit(e)} className="mb-4 grid gap-3 sm:grid-cols-2">
          {columns.map((c, i) => {
            const list = options(c, t);
            const value = draft.data[c] ?? '';
            const set = (v: string) => setDraft({ ...draft, data: { ...draft.data, [c]: v } });
            return (
              <label key={c} className="text-xs text-text-secondary">
                {label(c)}
                {list ? (
                  <select className={field} value={value} onChange={(e) => set(e.target.value)}>
                    {list.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
                  </select>
                ) : (
                  <input className={field} value={value} maxLength={500} required={i === 0 || c === 'title'} dir="auto" onChange={(e) => set(e.target.value)} />
                )}
              </label>
            );
          })}
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" type="submit" loading={busy} loadingLabel={t.save}>{t.save}</Button>
            <Button size="sm" variant="secondary" onClick={() => setDraft(null)}>{t.cancel}</Button>
          </div>
        </form>
      )}
      {rows.length === 0 ? <p className="text-sm text-text-muted">{t.empty}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {columns.map((c) => <th key={c} scope="col" className="border-b border-border p-2 text-start font-semibold text-text-primary">{label(c)}</th>)}
                <th className="border-b border-border p-2"><span className="sr-only">{t.edit}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="align-top text-text-secondary">
                  {columns.map((c) => {
                    const value = row.data[c] ?? '';
                    const text = options(c, t)?.find(([v]) => v === value)?.[1] ?? value;
                    return (
                      <td key={c} className="border-b border-border p-2" dir="auto">
                        {c === 'status' ? <span className={`whitespace-nowrap rounded-chip px-2 py-0.5 text-xs font-semibold ${badge[value] ?? ''}`}>{text}</span> : text}
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap border-b border-border p-2">
                    <Button size="sm" variant="ghost" onClick={() => setDraft({ id: row.id, data: { ...blank(), ...row.data } })}>{t.edit}</Button>
                    <Button size="sm" variant="ghost" onClick={() => (confirming === row.id ? void onDelete(row.id) : setConfirming(row.id))} onBlur={() => setConfirming(null)}>
                      {confirming === row.id ? t.confirm : t.del}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Contrast({ t }: { t: Text }) {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(`--${name}`);
  return (
    <section className={card} aria-label={t.contrast}>
      <h2 className="mb-3 text-base font-semibold text-text-primary">{t.contrast}</h2>
      <table className="w-full text-sm text-text-secondary">
        <thead><tr><th scope="col" className="p-2 text-start">{t.pair}</th><th scope="col" className="p-2 text-start">{t.ratio}</th></tr></thead>
        <tbody>
          {PAIRS.map(([fg, bg]) => {
            const ratio = contrast(read(fg), read(bg));
            return (
              <tr key={`${fg}-${bg}`}>
                <td className="border-t border-border p-2"><code dir="ltr">{fg} / {bg}</code></td>
                <td className="border-t border-border p-2">{ratio === null ? '—' : <span className={`rounded-chip px-2 py-0.5 ${badge[ratio >= 4.5 ? 'PASS' : 'FAIL']}`}>{ratio.toFixed(2)}</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function QualityBoardPage() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const t: Text = fa ? COPY.fa : COPY.en;
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>('sc');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [domain, setDomain] = useState('all');
  const [status, setStatus] = useState('all');

  const reload = useCallback(async () => {
    try {
      setEntries(await listEntries());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const run = async (task: () => Promise<void>) => {
    try {
      await task();
      await reload();
      return true;
    } catch {
      toast(t.failed, 'error');
      return false;
    }
  };

  const scoreRows = (entries ?? []).filter((e) => e.kind === 'score').map((e) => e.data);
  const s = scorecard(scoreRows);
  const num = new Intl.NumberFormat(i18n.language);
  const rowsFor = (kind: Kind) => (entries ?? []).filter((e) =>
    e.kind === kind && (kind !== 'score' || ((domain === 'all' || e.data.domain === domain) && (status === 'all' || e.data.status === status))));

  async function copy() {
    try {
      await navigator.clipboard.writeText(toMarkdown(scoreRows));
      toast(t.copied, 'success');
    } catch {
      toast(t.failed, 'error');
    }
  }

  return (
    <DashboardLayout>
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-inset bg-accent/10 text-accent" aria-hidden="true"><ClipboardCheck size={24} /></span>
        <div>
          <h1 className="text-xl font-bold text-text-primary">{t.title}</h1>
          <p className="text-sm text-text-secondary">{t.subtitle}</p>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((k) => (
          <Button key={k} size="sm" variant={tab === k ? 'primary' : 'secondary'} aria-pressed={tab === k} onClick={() => setTab(k)}>{t[k]}</Button>
        ))}
      </div>
      {failed ? <EmptyStateError icon={ClipboardCheck} title={t.failed} description="" onRetry={() => void reload()} />
        : entries === null ? <SkeletonCardList />
        : (
          <>
            {tab === 'sc' && (
              <>
                <div className={card}>
                  <p className="text-sm text-text-secondary">
                    <span className="me-2 text-3xl font-bold text-text-primary">{s.score === null ? '—' : num.format(s.score)}</span>{t.scoreLabel}
                  </p>
                  <div className="my-3 flex flex-wrap gap-2 text-xs font-semibold">
                    {([['PASS', s.pass], ['FAIL', s.fail], ['NOTRUN', s.notRun], ['DEFERRED', s.deferred]] as const).map(([k, n]) => (
                      <span key={k} className={`rounded-chip px-2 py-0.5 ${badge[k]}`}>{statusLabel(k)} {num.format(n)}</span>
                    ))}
                  </div>
                  <progress className="h-3 w-full accent-accent" value={s.pass} max={Math.max(scoreRows.length, 1)} aria-label="PASS" />
                  <p className="text-sm text-text-muted">{t.uneval}: {num.format(s.unevaluated)}%{s.unevaluated >= 20 ? ` — ${t.warn}` : ''}</p>
                </div>
                <div className={`${card} flex flex-wrap items-end gap-3`}>
                  {([['domain', domain, setDomain], ['status', status, setStatus]] as const).map(([c, value, set]) => (
                    <label key={c} className="text-xs text-text-secondary">
                      {t.cols[c]}
                      <select className={field} value={value} onChange={(e) => set(e.target.value)}>
                        <option value="all">{t.all}</option>
                        {options(c, t)?.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
                      </select>
                    </label>
                  ))}
                  <Button size="sm" variant="secondary" disabled={!scoreRows.length} onClick={() => void copy()}>{t.copy}</Button>
                  {!scoreRows.length && <Button size="sm" onClick={() => void run(() => loadTemplate(fa))}>{t.template}</Button>}
                </div>
              </>
            )}
            {TABS[tab].map((kind) => (
              <Section key={kind} kind={kind} rows={rowsFor(kind)} t={t}
                onSave={(k, data, id) => run(() => saveEntry(k, data, id))} onDelete={(id) => run(() => deleteEntry(id))} />
            ))}
            {tab === 'sc' && <Contrast t={t} />}
          </>
        )}
    </DashboardLayout>
  );
}
