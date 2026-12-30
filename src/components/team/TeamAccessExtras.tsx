import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { countOpenWork, fetchAccessEvents, type AccessEvent, type AccessMember, type WorkCounts } from '@/lib/teamAccess';

const FIELD = 'min-h-11 w-full rounded-lg border border-border bg-transparent px-3 text-sm text-text-primary sm:w-auto';
const CHECK = 'flex items-center gap-2 text-sm text-text-primary';
const nameOf = (m: AccessMember) => m.member_name || m.member_email;

export function OffboardingCard({ members, busy, onFinish }: { members: AccessMember[]; busy: boolean; onFinish: (leave: string, next: string) => void }) {
  const { t } = useTranslation('teamAccess');
  const [leave, setLeave] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState([false, false, false]);
  const [counts, setCounts] = useState<WorkCounts | 'error' | null>(null);

  useEffect(() => {
    let live = true;
    setCounts(null);
    setNext('');
    setDone([false, false, false]);
    if (leave) countOpenWork(leave).then((c) => live && setCounts(c), () => live && setCounts('error'));
    return () => { live = false; };
  }, [leave]);

  const present = members.some((m) => m.id === leave);
  const ready = present && next && done.every(Boolean) && counts && counts !== 'error';

  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold text-text-primary">{t('teamAccess.offboard')}</h2>
      <p className="text-sm text-text-secondary">{t('teamAccess.offboardHint')}</p>
      <div className="flex flex-wrap gap-2">
        <select className={FIELD} value={leave} onChange={(e) => setLeave(e.target.value)} aria-label={t('teamAccess.leaving')}>
          <option value="">{t('teamAccess.leaving')}</option>
          {members.map((m) => <option key={m.id} value={m.id}>{nameOf(m)}</option>)}
        </select>
        <select className={FIELD} value={next} onChange={(e) => setNext(e.target.value)} aria-label={t('teamAccess.successor')}>
          <option value="">{t('teamAccess.successor')}</option>
          {members.filter((m) => m.id !== leave && m.invite_status === 'active').map((m) => <option key={m.id} value={m.id}>{nameOf(m)}</option>)}
        </select>
      </div>
      {present && counts && (
        <p role="status" className="text-sm text-text-primary">
          {counts === 'error' ? t('teamAccess.countError') : t('teamAccess.counts', { ...counts })}
        </p>
      )}
      {['confirm', 'checkGear', 'checkTools'].map((k, i) => (
        <label key={k} className={CHECK}>
          <input type="checkbox" className="h-5 w-5 accent-primary" checked={done[i]} onChange={(e) => setDone(done.map((v, j) => (j === i ? e.target.checked : v)))} />
          {t(`teamAccess.${k}`)}
        </label>
      ))}
      <Button disabled={busy || !ready} onClick={() => onFinish(leave, next)}>{t('teamAccess.finish')}</Button>
    </Card>
  );
}

export function AccessHistory({ ownerId, version }: { ownerId: string; version: unknown }) {
  const { t, i18n } = useTranslation('teamAccess');
  const [events, setEvents] = useState<AccessEvent[] | 'error' | null>(null);
  useEffect(() => {
    fetchAccessEvents(ownerId).then(setEvents, () => setEvents('error'));
  }, [ownerId, version]);

  return (
    <Card className="space-y-2 p-4">
      <h2 className="font-semibold text-text-primary">{t('teamAccess.history')}</h2>
      {events === 'error' ? (
        <p role="alert" className="text-sm text-text-secondary">{t('teamAccess.loadError')}</p>
      ) : events && events.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('teamAccess.noHistory')}</p>
      ) : (
        <ul className="divide-y divide-border text-sm text-text-primary">
          {events?.map((e) => (
            <li key={e.id} className="py-2">
              {t(`teamAccess.event.${e.action}`)}: <bdi>{e.subject}</bdi>
              <span className="text-text-secondary"> · {new Date(e.created_at).toLocaleString(i18n.language)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
