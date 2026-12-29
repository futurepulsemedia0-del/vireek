import { useCallback, useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { useFranchiseNetworkT } from '@/i18n/franchiseNetworkNamespace';
import { fetchPricePolicies, fetchRoyaltyStatements } from '@/lib/franchiseGovernance';
import { ANSWER_FLOOR, fetchAudit, fetchCompare, fetchMatrix, rankLocations } from '@/lib/franchiseNetwork';
import type { FranchiseLocation } from '@/lib/franchise';
import { makeFormat, Note, Section, Skeleton, TD, TH, useLoad } from './NetworkShared';
import { StandardsSection } from './StandardsSection';

export function NetworkConsole({ groupId, locations }: { groupId: string; locations: FranchiseLocation[] }) {
  const { t, language } = useFranchiseNetworkT();
  const f = makeFormat(language);
  const [selected, setSelected] = useState('all');
  const [recent, setRecent] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  // `locations` is a dependency on purpose: inviting or removing one reloads the figures.
  const compare = useLoad(useCallback(async () => rankLocations(await fetchCompare(groupId)), [groupId, locations]));
  const standards = useLoad(useCallback(async () => {
    const [policies, cells] = await Promise.all([fetchPricePolicies(groupId), fetchMatrix(groupId)]);
    return { policies, cells };
  }, [groupId, locations]));
  const royalty = useLoad(useCallback(() => fetchRoyaltyStatements(groupId), [groupId]));
  const audit = useLoad(useCallback(() => fetchAudit(groupId), [groupId]));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rows = compare.data?.rows ?? [];
  const cells = standards.data?.cells ?? [];
  const current = rows.find((r) => r.location_id === selected);
  const select = (id: string) => {
    setSelected(id);
    if (id !== 'all') setRecent((r) => [id, ...r.filter((x) => x !== id)].slice(0, 3));
  };
  const needle = query.trim().toLocaleLowerCase();
  const matches = rows.filter((r) => r.label.toLocaleLowerCase().includes(needle));
  const shown = current ? [current] : matches;
  const label = (id: string | null) => locations.find((l) => l.id === id)?.label ?? '';

  const alerts = rows.flatMap((r) => {
    const out: string[] = [];
    if (r.answerRate !== null && r.answerRate < ANSWER_FLOOR) out.push(t('alert_answer', { name: r.label, rate: f.pct(r.answerRate), floor: f.pct(ANSWER_FLOOR) }));
    const drift = cells.filter((c) => c.location_id === r.location_id && c.state === 'drift').length;
    if (drift) out.push(t('alert_drift', { name: r.label, count: drift }));
    return out;
  });

  const sum = (k: 'calls' | 'answered') => (current ? [current] : rows).reduce((s, r) => s + r[k], 0);
  const calls = sum('calls');
  const kpis = [
    [t('calls'), f.num(calls)],
    [t('answered'), f.pct(calls ? sum('answered') / calls : null)],
    [`${t('booked')} · ${t('estimated')}`, f.pct(current ? current.rate : compare.data?.networkRate ?? null)],
    [t('rank'), current?.rank ? `${f.num(current.rank)}/${f.num(rows.filter((r) => r.rank).length)}` : '—'],
  ];

  const statements = (royalty.data ?? []).filter((s) => selected === 'all' || s.location_id === selected).slice(0, 24);
  const fresh = locations.filter((l) => l.status !== 'declined').map((l) => {
    const row = rows.find((r) => r.location_id === l.id);
    const mine = cells.filter((c) => c.location_id === l.id);
    return {
      ...l,
      steps: [
        ['step_joined', l.status === 'active'],
        ['step_prices', mine.length > 0 && mine.every((c) => c.state !== 'drift')],
        ['step_call', (row?.calls ?? 0) > 0],
      ] as const,
      isNew: l.status === 'invited' || !!row?.ramping,
    };
  }).filter((l) => l.isNew);

  return (
    <div className="mb-8 space-y-4">
      <header>
        <p className="text-xs font-semibold text-text-secondary">{t('title')}</p>
        <p className="font-serif text-xl text-text-primary">{t('lede')}</p>
      </header>

      <div className="flex flex-wrap items-end gap-2">
        <div className="w-56"><Input ref={searchRef} label={t('search')} placeholder="/" value={query} onChange={(e) => { setQuery(e.target.value); setSelected('all'); }} /></div>
        <div className="w-56">
          <Select label={t('location')} value={selected} onChange={(e) => select(e.target.value)}>
            <option value="all">{t('all')}</option>
            {(needle ? matches : rows).map((r) => <option key={r.location_id} value={r.location_id}>{r.label}</option>)}
          </Select>
        </div>
        {recent.map((id) => <Button key={id} variant="secondary" size="sm" aria-label={`${t('recent')}: ${label(id)}`} onClick={() => select(id)}>{label(id)}</Button>)}
      </div>
      <p role="status" className="flex items-center gap-2 rounded-lg border border-accent-subtle-border bg-accent-subtle px-3 py-2 text-sm font-medium text-text-primary">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
        {t('viewing', { name: current?.label ?? t('all') })}
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-bg-secondary p-4">
            <p className="font-serif text-2xl tabular-nums text-text-primary">{compare.loading && !compare.data ? '…' : v}</p>
            <p className="text-xs text-text-secondary">{k}</p>
          </div>
        ))}
      </div>

      <Section id="alerts" title={t('alerts')}>
        {alerts.length ? (
          <ul className="space-y-2">{alerts.map((a) => <li key={a} className="rounded-lg bg-bg-tertiary px-3 py-2 text-sm text-text-primary">{a}</li>)}</ul>
        ) : <Note>{compare.loading ? t('loading') : t('alerts_none')}</Note>}
      </Section>

      <Section id="compare" title={t('compare')} error={compare.error} onRetry={compare.reload}>
        {!compare.data ? <Skeleton /> : !rows.length ? <Note>{t('empty')}</Note> : !shown.length ? <Note>{t('no_match')}</Note> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse tabular-nums">
                <thead><tr>{['#', t('location'), t('booked'), t('range'), t('answered'), t('missed')].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}</tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.location_id}>
                      <td className={TD}>{r.rank ? f.num(r.rank) : '—'}</td>
                      <td className={TD}>
                        <button type="button" className="focus-ring min-h-touch font-semibold underline-offset-2 hover:underline" onClick={() => select(r.location_id)}>{r.label}</button>
                        {r.rank === 1 && rows.filter((x) => x.rank).length > 1 && <span className="ms-2 rounded-md bg-warning-subtle px-2 py-0.5 text-xs">{t('needs_support')}</span>}
                        {r.ramping && <span className="ms-2 rounded-md bg-accent-subtle px-2 py-0.5 text-xs">{t('ramping')}</span>}
                        {!r.ramping && r.small && <span className="ms-2 rounded-md bg-bg-tertiary px-2 py-0.5 text-xs">{t('small')}</span>}
                      </td>
                      <td className={TD}>{r.rank ? f.pct(r.rate) : '—'}</td>
                      <td className={TD}>
                        {r.range ? (
                          <div className="min-w-24">
                            <div aria-hidden="true" dir="ltr" className="relative h-2 rounded bg-bg-tertiary">
                              <span className="absolute inset-y-0 rounded bg-viz-1" style={{ left: `${r.range[0] * 100}%`, width: `${(r.range[1] - r.range[0]) * 100}%` }} />
                              {compare.data?.networkRate != null && <span className="absolute -inset-y-0.5 w-0.5 bg-text-primary" style={{ left: `${compare.data.networkRate * 100}%` }} />}
                            </div>
                            <span className="text-xs text-text-secondary">{f.pct(r.range[0])}–{f.pct(r.range[1])}</span>
                          </div>
                        ) : '—'}
                      </td>
                      <td className={TD}>{f.pct(r.answerRate)}</td>
                      <td className={TD}>{f.num(r.calls - r.answered)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-2 space-y-1"><Note>{t('compare_note')}</Note><Note>{t('answered_hint')}. {t('ai_note')}</Note></div>
          </>
        )}
      </Section>

      <Section id="standards" title={t('standards')} error={standards.error} onRetry={standards.reload}>
        <StandardsSection policies={standards.data?.policies ?? []} cells={cells} locations={rows} loading={!standards.data || !compare.data}
          onChanged={() => { void standards.reload(); void audit.reload(); }} />
      </Section>

      <Section id="royalty" title={t('royalty')} error={royalty.error} onRetry={royalty.reload}>
        {!royalty.data ? <Skeleton /> : !statements.length ? <Note>{t('royalty_empty')}</Note> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse tabular-nums">
              <thead><tr>{[t('period'), t('location'), t('gross'), t('fee'), t('status')].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}</tr></thead>
              <tbody>{statements.map((s) => (
                <tr key={s.id}>
                  <td className={TD}>{f.date(s.period_start)} – {f.date(s.period_end)}</td>
                  <td className={TD}>{label(s.location_id)}</td>
                  <td className={TD}>{f.money(s.gross_revenue_cents)}</td>
                  <td className={TD}>{f.money(s.royalty_amount_cents)}</td>
                  <td className={TD}>{t(`status_${s.status}`)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Section>

      <Section id="governance" title={t('governance')} error={audit.error} onRetry={audit.reload}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead><tr>{[t('gov_data'), t('gov_center'), t('gov_branch')].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              <tr><td className={TD}>{t('gov_calls')}</td><td className={TD}>{t('gov_calls_center')}</td><td className={TD}>{t('gov_calls_branch')}</td></tr>
              <tr><td className={TD}>{t('gov_price')}</td><td className={TD}>{t('gov_price_center')}</td><td className={TD}>{t('gov_price_branch')}</td></tr>
            </tbody>
          </table>
        </div>
        <h3 className="mb-2 mt-4 text-sm font-semibold text-text-primary">{t('audit')}</h3>
        {audit.data?.length ? (
          <ul className="space-y-1">{audit.data.map((a) => (
            <li key={a.id} className="text-sm text-text-primary">{f.date(a.created_at)} · {t(`audit_${a.action}`)} · {a.subject}{a.location_id ? ` · ${label(a.location_id)}` : ''}</li>
          ))}</ul>
        ) : <Note>{audit.loading ? t('loading') : t('audit_empty')}</Note>}
      </Section>

      <Section id="onboarding" title={t('onboarding')}>
        {fresh.length ? (
          <ul className="space-y-2">{fresh.map((l) => (
            <li key={l.id} className="rounded-xl bg-bg-tertiary p-3">
              <p className="text-sm font-semibold text-text-primary">{l.label}</p>
              <ul className="mt-1 flex flex-wrap gap-x-4 text-xs text-text-secondary">
                {l.steps.map(([k, ok]) => <li key={k}><span aria-hidden="true">{ok ? '✓' : '○'}</span> {t(k)}: {t(ok ? 'done' : 'pending')}</li>)}
              </ul>
            </li>
          ))}</ul>
        ) : <Note>{t('onboarding_none')}</Note>}
      </Section>
    </div>
  );
}
