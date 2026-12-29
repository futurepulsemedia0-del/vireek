import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { useFranchiseNetworkT } from '@/i18n/franchiseNetworkNamespace';
import { disputeRoyalty, fetchMyBranch } from '@/lib/franchiseNetwork';
import { makeFormat, Note, Section, TD, TH, useLoad } from './NetworkShared';

/** What an accepted branch account sees. Renders nothing for accounts outside a network. */
export function BranchPanel() {
  const { t, language } = useFranchiseNetworkT();
  const { toast } = useToast();
  const f = makeFormat(language);
  const [sent, setSent] = useState<string[]>([]);
  const branch = useLoad(useCallback(() => fetchMyBranch(), []));
  const v = branch.data;
  if (!v && !branch.error) return null;

  const report = async (id: string) => {
    try {
      await disputeRoyalty(id);
      setSent((s) => [...s, id]);
      toast(t('disputed'), 'success');
    } catch {
      toast(t('action_failed'), 'error');
    }
  };

  return (
    <div className="mb-8">
      <Section id="branch" title={t('branch_title', { network: v?.network_name ?? '' })} error={branch.error} onRetry={branch.reload}>
        {v && (
          <div className="space-y-3">
            <div className="rounded-xl bg-bg-tertiary p-3">
              <p className="font-serif text-2xl text-text-primary">{v.network_rate === null ? '—' : f.pct(v.network_rate)}</p>
              <Note>{t('network_avg')}</Note>
              {v.network_rate === null && <Note>{t('network_hidden')}</Note>}
            </div>
            {v.royalty.length === 0 ? <Note>{t('royalty_empty')}</Note> : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse tabular-nums">
                  <thead><tr>{[t('period'), t('gross'), t('fee'), t('status'), ''].map((h, i) => <th key={i} className={TH}>{h}</th>)}</tr></thead>
                  <tbody>{v.royalty.map((s) => (
                    <tr key={s.id}>
                      <td className={TD}>{f.date(s.period_start)} – {f.date(s.period_end)}</td>
                      <td className={TD}>{f.money(s.gross_revenue_cents)}</td>
                      <td className={TD}>{f.money(s.royalty_amount_cents)}</td>
                      <td className={TD}>{t(`status_${s.status}`)}</td>
                      <td className={TD}><Button variant="ghost" size="sm" disabled={sent.includes(s.id)} onClick={() => report(s.id)}>{t('dispute')}</Button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}
