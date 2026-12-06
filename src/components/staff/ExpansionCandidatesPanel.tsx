import { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/Skeleton';
import { fetchExpansionCandidates } from '@/lib/expansionCandidatesApi';
import {
  EXPANSION_DEFAULT_THRESHOLD_PCT,
  EXPANSION_DIMENSION_LABELS,
  parseThresholdPct,
  type ExpansionOverview,
} from '@/lib/expansionCandidates';

interface ExpansionCandidatesPanelProps {
  /** Opens the account in the existing staff account detail (audited there). */
  onOpen: (accountId: string) => void;
}

type LoadState = 'loading' | 'forbidden' | 'error' | 'ready';
const FIELD = 'focus-ring w-24 rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';

/**
 * Staff-only list of paying accounts close to a plan limit (minutes, seats, locations, numbers).
 * Playbook: docs/customer-success/expansion.md. Staff panels in this folder use plain English strings (see AtRiskAccountsPanel).
 */
export function ExpansionCandidatesPanel({ onOpen }: ExpansionCandidatesPanelProps) {
  const [input, setInput] = useState(String(EXPANSION_DEFAULT_THRESHOLD_PCT));
  const [threshold, setThreshold] = useState(EXPANSION_DEFAULT_THRESHOLD_PCT);
  const [state, setState] = useState<LoadState>('loading');
  const [data, setData] = useState<ExpansionOverview | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    const r = await fetchExpansionCandidates(threshold);
    if (ticket !== latest.current) return; // a newer request superseded this one
    if (r.ok) { setData(r.overview); setState('ready'); }
    else setState(r.reason === 'forbidden' ? 'forbidden' : 'error');
  }, [threshold]);

  useEffect(() => { void load(); }, [load]);

  const parsed = parseThresholdPct(input);
  const apply = () => { if (parsed !== null) { setState('loading'); setThreshold(parsed); } };

  if (state === 'loading') {
    return (
      <Card interactive={false} padding="sm" aria-busy="true" className="space-y-3">
        <p className="sr-only" role="status">Loading expansion candidates…</p>
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-24 w-full" />
      </Card>
    );
  }
  if (state === 'forbidden') {
    return <Card interactive={false} padding="sm" role="alert"><p className="text-sm text-text-secondary">Expansion candidates are available to Vireek staff only.</p></Card>;
  }
  if (state === 'error' || !data) {
    return (
      <Card interactive={false} padding="sm" error role="alert" className="space-y-3">
        <p className="text-sm text-text-primary">Couldn’t load expansion candidates.</p>
        <Button variant="secondary" onClick={() => { setState('loading'); void load(); }}>Retry</Button>
      </Card>
    );
  }

  return (
    <Card interactive={false} padding="sm" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Expansion candidates</h2>
          <p className="text-xs text-text-secondary">Paying accounts at or above the threshold on minutes, seats, locations or numbers. Accounts with open billing problems are excluded.</p>
        </div>
        <div className="flex items-end gap-2">
          <label className="text-xs text-text-secondary">
            Threshold (%)
            <input
              className={`${FIELD} mt-1 block`}
              inputMode="numeric"
              value={input}
              aria-invalid={parsed === null}
              aria-describedby="expansion-threshold-hint"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
            />
          </label>
          <Button variant="secondary" onClick={apply} disabled={parsed === null}>Apply</Button>
        </div>
      </div>
      <p id="expansion-threshold-hint" className={`text-xs ${parsed === null ? 'text-danger' : 'text-text-secondary'}`}>Whole percent from 50 to 200.</p>

      <p className="text-xs text-text-secondary" role="status">
        {data.matched} of {data.scanned} paying accounts at or above {data.thresholdPct}%
        {data.matched > data.candidates.length ? ` (showing the top ${data.candidates.length})` : ''}.
      </p>

      {data.candidates.length === 0 ? (
        <p className="text-sm text-text-secondary">No accounts at or above this threshold.</p>
      ) : (
        <ul className="divide-y divide-border">
          {data.candidates.map((c) => (
            <li key={c.accountId} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary">{c.companyName ?? 'Unnamed business'}</p>
                <p className="text-xs text-text-secondary">
                  {c.tier} · {c.calls30d} calls in the last 30 days ·{' '}
                  {c.dimensions.map((d) => `${EXPANSION_DIMENSION_LABELS[d.key]} ${d.used}/${d.limit} (${d.pct}%)`).join(' · ')}
                </p>
              </div>
              <Button variant="secondary" onClick={() => onOpen(c.accountId)}>Open account</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
