import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/acquisitions/acquisitionUi';
import { useToast } from '@/contexts/ToastContext';
import { linkState } from '@/lib/exitReadiness';
import { fetchAccessLogs, fetchLinks, revokeLink } from '@/lib/exitReadinessApi';
import { Loadable, Panel, day, tdCls, thCls, useLoad, type TabProps } from './ui';

export function DataRoomTab({ ownerId, t, lang }: TabProps) {
  const load = useLoad(async () => {
    const [links, logs] = await Promise.all([fetchLinks(ownerId), fetchAccessLogs(ownerId)]);
    return { links, logs };
  }, ownerId);
  const { toast } = useToast();
  const [busy, setBusy] = useState('');
  const revoke = async (id: string) => {
    setBusy(id);
    try {
      await revokeLink(id);
      toast(t('saved'), 'success');
    } catch {
      toast(t('saveError'), 'error');
    } finally {
      await load.reload();
      setBusy('');
    }
  };

  return (
    <Loadable load={load} t={t}>
      {({ links, logs }) => (
        <>
          <Panel title={t('dataroom')} sub={t('drSub')}>
            <Link to="/dashboard/exit-readiness" className="focus-ring mb-3 inline-block rounded text-sm font-semibold text-accent">{t('drManage')}</Link>
            {links.length === 0 ? <p className="text-sm text-text-secondary">{t('noLinks')}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] border-collapse text-sm">
                  <thead><tr>{[t('who'), t('access'), t('expires'), t('status')].map((h) => <th key={h} scope="col" className={thCls}>{h}</th>)}<th className={thCls} /></tr></thead>
                  <tbody>
                    {links.map((l) => {
                      const state = linkState(l);
                      return (
                        <tr key={l.id}>
                          <td className={tdCls}><b>{l.recipientLabel ?? l.label}</b><div className="text-xs text-text-secondary">{l.label}</div></td>
                          <td className={tdCls}>{l.sections.join(', ')}</td>
                          <td className={tdCls}>{day(l.expiresAt, lang)}</td>
                          <td className={tdCls}><Pill tone={state === 'active' ? 'good' : state === 'revoked' ? 'bad' : 'neutral'}>{t(`ls_${state}`)}</Pill></td>
                          <td className={tdCls}>{state === 'active' && <Button onClick={() => void revoke(l.id)} disabled={busy === l.id}>{t('revoke')}</Button>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title={t('log')}>
            {logs.length === 0 ? <p className="text-sm text-text-secondary">{t('noLog')}</p> : (
              <ul className="space-y-1 text-sm text-text-secondary">
                {logs.slice(0, 20).map((g) => {
                  const link = links.find((l) => l.id === g.linkId);
                  return <li key={g.id}>{link?.recipientLabel ?? link?.label ?? '—'} · {t(`o_${g.outcome}`)} · {day(g.accessedAt, lang)}</li>;
                })}
              </ul>
            )}
          </Panel>
        </>
      )}
    </Loadable>
  );
}
