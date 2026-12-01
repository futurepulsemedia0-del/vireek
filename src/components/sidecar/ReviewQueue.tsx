/** Review queue (reconciliation mismatches) and human confirmation of customer matches. */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useSidecarT } from '@/i18n/sidecarNamespace';
import { decideMatch, fetchReviewItems, fetchSuggestedMatches, resolveItem, runReconciliation, suggestMatches, type MatchRow, type ReviewItemRow } from '@/lib/sidecarApi';
import { INPUT_CLASS, errText, useOnline } from './shared';

export function ReviewQueue({ sourceId }: { sourceId: string }) {
  const { t } = useSidecarT();
  const { toast } = useToast();
  const online = useOnline();
  const [items, setItems] = useState<ReviewItemRow[] | null>(null);
  const [matches, setMatches] = useState<MatchRow[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError(false);
    try {
      const [i, m] = await Promise.all([fetchReviewItems(sourceId), fetchSuggestedMatches(sourceId)]);
      setItems(i);
      setMatches(m);
    } catch {
      setError(true);
    }
  }, [sourceId]);
  useEffect(() => {
    setItems(null);
    setMatches(null);
    void load();
  }, [load]);

  const act = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    try {
      const msg = await fn();
      if (msg) toast(msg, 'success');
      await load();
    } catch (e) {
      toast(errText(t, e), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (error) return <EmptyState variant="load-failed" title={t('page.loadFailed')} action={{ label: t('page.retry'), onClick: () => void load() }} />;
  if (items === null || matches === null) return <p role="status" className="text-sm text-text-secondary">{t('page.loading')}</p>;

  return (
    <div className="space-y-6">
      <Card padding="md" interactive={false} className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{t('review.title')}</h2>
          <p className="text-xs text-text-secondary">{t('review.hint')}</p>
        </div>
        <Button size="sm" variant="secondary" loading={busy === 'recon'} loadingLabel={t('review.running')} disabled={!online} disabledReason={t('page.offline')}
          onClick={() => void act('recon', async () => { const r = await runReconciliation(sourceId); return t('review.ran', { linked: r.linked, applied: r.applied, items: r.reviewItems }); })}>{t('review.run')}</Button>
        {items.length === 0 ? (
          <EmptyState compact title={t('review.empty')} description={t('review.emptyBody')} />
        ) : (
          <ul className="space-y-3">
            {items.map((it) => (
              <li key={it.id} className="space-y-2 rounded-control border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-text-primary">{t(`review.kinds.${it.kind}`, { defaultValue: it.kind })}</span>
                  <span className={it.severity === 'high' ? 'font-medium text-danger' : 'text-text-secondary'}>{t(`review.severity.${it.severity}`)}</span>
                </div>
                <dl className="grid grid-cols-1 gap-x-6 text-xs text-text-secondary sm:grid-cols-2">
                  {Object.entries(it.details).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2"><dt>{k}</dt><dd className="text-text-primary">{String(v ?? '')}</dd></div>
                  ))}
                </dl>
                <label htmlFor={`note-${it.id}`} className="block text-xs text-text-secondary">{t('review.note')}</label>
                <input id={`note-${it.id}`} className={INPUT_CLASS} maxLength={500} value={notes[it.id] ?? ''} onChange={(e) => setNotes({ ...notes, [it.id]: e.target.value })} />
                <div className="flex gap-2">
                  <Button size="xs" disabled={!online} disabledReason={t('page.offline')} loading={busy === `r${it.id}`} onClick={() => void act(`r${it.id}`, async () => { await resolveItem(it.id, 'resolved', notes[it.id]); return t('review.resolved'); })}>{t('review.resolve')}</Button>
                  <Button size="xs" variant="ghost" disabled={!online} disabledReason={t('page.offline')} loading={busy === `d${it.id}`} onClick={() => void act(`d${it.id}`, async () => { await resolveItem(it.id, 'dismissed', notes[it.id]); return t('review.dismissed'); })}>{t('review.dismiss')}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card padding="md" interactive={false} className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{t('review.matchesTitle')}</h2>
          <p className="text-xs text-text-secondary">{t('review.matchesHint')}</p>
        </div>
        <Button size="sm" variant="secondary" loading={busy === 'suggest'} loadingLabel={t('review.suggesting')} disabled={!online} disabledReason={t('page.offline')}
          onClick={() => void act('suggest', async () => { const r = await suggestMatches(sourceId); return t('review.suggested', { n: r.suggestions }); })}>{t('review.suggest')}</Button>
        {matches.length === 0 ? (
          <EmptyState compact title={t('review.noMatches')} />
        ) : (
          <ul className="space-y-3">
            {matches.map((m) => (
              <li key={m.id} className="space-y-2 rounded-control border border-border p-3 text-sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div><p className="text-xs text-text-secondary">{t('review.theirCustomer')}</p><p className="text-text-primary">{m.external?.name}</p><p className="text-xs text-text-secondary">{[m.external?.email, m.external?.phone].filter(Boolean).join(' · ')}</p></div>
                  <div><p className="text-xs text-text-secondary">{t('review.yourCustomer')}</p><p className="text-text-primary">{m.customer?.name}</p><p className="text-xs text-text-secondary">{[m.customer?.email, m.customer?.phone].filter(Boolean).join(' · ')}</p></div>
                </div>
                <p className="text-xs text-text-secondary">{t('review.score')}: {Math.round(m.score * 100)}% · {t('review.reasonsLabel')}: {m.reasons.map((r) => t(`review.reasons.${r}`, { defaultValue: r })).join(', ')}</p>
                <div className="flex gap-2">
                  <Button size="xs" disabled={!online} disabledReason={t('page.offline')} loading={busy === `c${m.id}`} onClick={() => void act(`c${m.id}`, async () => { await decideMatch(m.id, 'confirm'); return t('review.decided'); })}>{t('review.confirm')}</Button>
                  <Button size="xs" variant="ghost" disabled={!online} disabledReason={t('page.offline')} loading={busy === `x${m.id}`} onClick={() => void act(`x${m.id}`, async () => { await decideMatch(m.id, 'reject'); return t('review.decided'); })}>{t('review.reject')}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
