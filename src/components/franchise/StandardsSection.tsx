import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/contexts/ToastContext';
import { useFranchiseNetworkT } from '@/i18n/franchiseNetworkNamespace';
import { publishPolicy, REASONS, resolveDrift, undoPublish, type CompareRow, type MatrixCell, type Reason } from '@/lib/franchiseNetwork';
import type { PricePolicy } from '@/lib/franchiseGovernance';
import { makeFormat, Note, Skeleton } from './NetworkShared';

const CELL: Record<MatrixCell['state'], { mark: string; cls: string }> = {
  match: { mark: '=', cls: 'border-transparent bg-bg-tertiary text-text-secondary' },
  override: { mark: '▲', cls: 'border-warning/40 bg-warning-subtle text-text-primary' },
  drift: { mark: '≠', cls: 'border-dashed border-danger bg-danger-subtle text-text-primary' },
  advisory: { mark: '~', cls: 'border-border bg-bg-secondary text-text-secondary' },
};

export function StandardsSection({ policies, cells, locations, loading, onChanged }: {
  policies: PricePolicy[]; cells: MatrixCell[]; locations: CompareRow[]; loading: boolean; onChanged: () => void;
}) {
  const { t, language } = useFranchiseNetworkT();
  const { toast } = useToast();
  const f = makeFormat(language);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<MatrixCell | null>(null);
  const [reasons, setReasons] = useState<Record<string, Reason>>({});
  const [reverting, setReverting] = useState<MatrixCell | null>(null);
  const [policyId, setPolicyId] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [done, setDone] = useState<{ id: string; count: number } | null>(null);

  const name = (id: string) => locations.find((l) => l.location_id === id)?.label ?? '';
  const policy = (id: string) => policies.find((p) => p.id === id);
  const stateText = (c: MatrixCell) => t(`state_${c.state}`, { reason: c.reason_code ? t(`reason_${c.reason_code}`) : '' });
  const cellText = (c: MatrixCell) =>
    `${policy(c.policy_id)?.service_name}, ${name(c.location_id)}: ${stateText(c)}, ${c.local_price_cents === null ? t('no_local') : f.money(c.local_price_cents)}`;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch { toast(t('action_failed'), 'error'); } finally { setBusy(false); onChanged(); }
  };

  if (loading) return <Skeleton />;
  if (!policies.length || !locations.length) {
    return (
      <div className="space-y-2">
        <Note>{t(locations.length ? 'standards_empty' : 'empty')}</Note>
        <Link to="/dashboard/franchise/governance" className="focus-ring inline-flex min-h-touch items-center text-sm font-semibold text-accent-text underline">{t('open_governance')}</Link>
      </div>
    );
  }

  const drifts = cells.filter((c) => c.state === 'drift');
  const publishable = policies.filter((p) => p.enforcement !== 'recommended');
  const chosen = publishable.find((p) => p.id === policyId) ?? publishable[0];
  const affected = chosen ? cells.filter((c) => c.policy_id === chosen.id && (c.state === 'drift' || c.local_price_cents === null)) : [];

  return (
    <div className="space-y-4">
      <Note>{t('standards_note')}</Note>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr>
              <td />
              {locations.map((l) => <th key={l.location_id} scope="col" title={l.label} className="max-w-24 truncate px-1 font-medium text-text-secondary">{l.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {policies.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="min-w-32 pe-2 text-start text-sm font-medium text-text-primary">{p.service_name}</th>
                {locations.map((l) => {
                  const c = cells.find((x) => x.policy_id === p.id && x.location_id === l.location_id);
                  if (!c) return <td key={l.location_id} />;
                  return (
                    <td key={l.location_id}>
                      <button type="button" onClick={() => setPicked(c)} aria-label={cellText(c)} aria-pressed={picked?.policy_id === p.id && picked.location_id === l.location_id}
                        className={`focus-ring h-11 w-full min-w-11 rounded-md border ${CELL[c.state].cls}`}>
                        {CELL[c.state].mark}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {picked && <p role="status" className="rounded-xl bg-bg-tertiary p-3 text-sm text-text-primary">{cellText(cells.find((c) => c.policy_id === picked.policy_id && c.location_id === picked.location_id) ?? picked)}</p>}

      {drifts.length ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-text-primary">{t('drift_open', { count: drifts.length })}</h3>
          <ul className="space-y-2">
            {drifts.map((c) => {
              const key = `${c.policy_id}:${c.location_id}`;
              const reason = reasons[key] ?? REASONS[0];
              return (
                <li key={key} className="rounded-xl bg-bg-tertiary p-3">
                  <p className="mb-2 text-sm text-text-primary">{cellText(c)}</p>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-56">
                      <Select label={t('reason')} value={reason} onChange={(e) => setReasons((r) => ({ ...r, [key]: e.target.value as Reason }))}>
                        {REASONS.map((r) => <option key={r} value={r}>{t(`reason_${r}`)}</option>)}
                      </Select>
                    </div>
                    <Button variant="secondary" disabled={busy || c.local_price_cents === null}
                      onClick={() => run(() => resolveDrift(c.policy_id, c.location_id, 'keep', reason))}>{t('keep')}</Button>
                    {policy(c.policy_id)?.enforcement !== 'recommended' && (
                      <Button variant="secondary" disabled={busy} onClick={() => setReverting(c)}>{t('revert')}</Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : <Note>{t('drift_none')}</Note>}

      {chosen && (
        <div className="space-y-3 rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-64">
              <Select label={t('publish')} value={chosen.id} onChange={(e) => { setPolicyId(e.target.value); setReviewing(false); setDone(null); }}>
                {publishable.map((p) => <option key={p.id} value={p.id}>{p.service_name}</option>)}
              </Select>
            </div>
            <Button variant="primary" disabled={busy || reviewing} onClick={() => { setReviewing(true); setDone(null); }}>{t('review')}</Button>
          </div>
          {reviewing && (
            <div className="space-y-2 rounded-xl bg-bg-tertiary p-3">
              <p className="text-sm font-semibold text-text-primary">{t('publish_diff', { count: affected.length, price: f.money(chosen.price_cents) })}</p>
              <ul className="text-sm text-text-secondary">
                {affected.map((c) => <li key={c.location_id}>{name(c.location_id)}: {c.local_price_cents === null ? t('no_local') : f.money(c.local_price_cents)} → {f.money(chosen.price_cents)}</li>)}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" disabled={busy || !affected.length} onClick={() => run(async () => {
                  const r = await publishPolicy(chosen.id, chosen.price_cents);
                  setReviewing(false);
                  setDone(r.publish_id ? { id: r.publish_id, count: r.changed } : null);
                  toast(t('published', { count: r.changed }), 'success');
                })}>{t('publish_go')}</Button>
                <Button variant="ghost" onClick={() => setReviewing(false)}>{t('cancel')}</Button>
              </div>
            </div>
          )}
          {done && (
            <div role="status" className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-text-primary">{t('published', { count: done.count })}</span>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(async () => {
                const restored = await undoPublish(done.id);
                setDone(null);
                toast(t('undone', { count: restored }), 'success');
              })}>{t('undo')}</Button>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!reverting}
        title={t('revert')}
        description={reverting ? t('revert_confirm', { service: policy(reverting.policy_id)?.service_name, name: name(reverting.location_id), price: f.money(policy(reverting.policy_id)?.price_cents ?? 0) }) : ''}
        confirmLabel={t('revert')}
        onCancel={() => setReverting(null)}
        onConfirm={async () => {
          const c = reverting;
          setReverting(null);
          if (c) await run(() => resolveDrift(c.policy_id, c.location_id, 'revert'));
        }}
      />
    </div>
  );
}
