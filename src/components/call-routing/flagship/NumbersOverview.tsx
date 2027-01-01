import { Link } from 'react-router-dom';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import { fetchNumberHealth, viewOf } from '@/lib/numberHealth';
import { fetchPhoneNumbers, formatPhoneNumber } from '@/lib/phoneNumbers';
import { Chip, Panel, type Tone } from './Panel';
import { useLoad } from './useLoad';

const REPUTATION_TONE: Record<string, Tone> = { ok: 'ok', watch: 'warn', action: 'bad', unknown: 'none' };

export function NumbersOverview({ ownerId, refreshKey = '' }: { ownerId: string; refreshKey?: string }) {
  const { t } = usePhoneFlagshipT();
  const [state, retry] = useLoad(`${ownerId}:${refreshKey}`, async () => {
    const numbers = (await fetchPhoneNumbers()).filter((n) => n.status !== 'released');
    // Reputation is extra detail: if it cannot be read, say "not checked" and keep the list.
    const health = await fetchNumberHealth(numbers.map((n) => n.id)).catch(() => new Map());
    return { numbers, health };
  });

  return (
    <Panel title={t('numbers.title')} state={state} onRetry={retry}>
      {({ numbers, health }) =>
        numbers.length === 0 ? (
          <p className="text-sm text-text-secondary">{t('numbers.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-text-secondary">
                <tr className="border-b border-border">
                  {['number', 'role', 'location', 'status', 'reputation'].map((k) => (
                    <th key={k} scope="col" className="px-3 py-2 text-start font-medium">{t(`numbers.${k}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {numbers.map((n) => {
                  const view = viewOf(health.get(n.id));
                  return (
                    <tr key={n.id} className="border-b border-border align-top">
                      <td className="px-3 py-2 tabular-nums text-text-primary">
                        <span dir="ltr">{formatPhoneNumber(n.phone_number)}</span>
                        <span className="block text-xs text-text-secondary">{n.friendly_name}</span>
                      </td>
                      <td className="px-3 py-2">{t(n.is_primary ? 'numbers.primary' : 'numbers.additional')}</td>
                      <td className="px-3 py-2">{n.assigned_location ?? '—'}</td>
                      <td className="px-3 py-2"><Chip tone={n.status === 'active' ? 'ok' : 'warn'}>{t(`numberStatus.${n.status}`)}</Chip></td>
                      <td className="px-3 py-2">
                        <Chip tone={REPUTATION_TONE[view.severity] ?? 'none'}>{t(`reputation.${view.severity}`)}</Chip>
                        {view.row && view.stale && <span className="block text-xs text-text-secondary">{t('numbers.stale')}</span>}
                        {(view.severity === 'action' || view.severity === 'watch') && (
                          <Link to="/dashboard/phone-numbers/reputation" className="focus-ring block text-xs text-accent hover:underline">{t('numbers.fix')}</Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      }
    </Panel>
  );
}
