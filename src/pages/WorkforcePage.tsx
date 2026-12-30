/** Workforce — /dashboard/workforce. Owner-only, read-only view over HR data (owner-only under RLS). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Lock, ShieldCheck, Users } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { HiringReport } from '@/components/workforce/HiringReport';
import { SkillMatrix } from '@/components/workforce/SkillMatrix';
import { SkeletonCardList, SkeletonStatGrid } from '@/components/Skeleton';
import { Pill, StatTile, type Tone } from '@/components/hr/HrUi';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkforceT } from '@/i18n/workforceNamespace';
import { localIsoDate } from '@/lib/hrOnboarding';
import { fetchHrData, type HrData } from '@/lib/hrOnboardingApi';
import { buildMatrix, CREDENTIAL_TYPES, needsAttention, summarizeMatrix, type CellState } from '@/lib/workforce';

const TONE: Record<CellState, Tone> = {
  verified: 'success', received: 'accent', expiring: 'warning', expired: 'danger', requested: 'neutral', missing: 'neutral',
};
const LINKS = [
  ['hr', '/dashboard/hr'],
  ['retention', '/dashboard/technician-retention'],
  ['apprenticeship', '/dashboard/apprenticeship'],
  ['skills', '/dashboard/skill-graph'],
  ['talent', '/dashboard/talent'],
] as const;
const LINK_CLASS =
  'focus-ring inline-flex min-h-[44px] items-center rounded-xl border border-border bg-bg-secondary px-4 text-sm font-semibold text-text-primary hover:border-accent/40';

export function WorkforcePage() {
  const { profile, isOwner } = useAuth();
  const { t, language } = useWorkforceT();
  const ownerId = isOwner ? (profile?.id ?? null) : null;
  const today = useMemo(() => localIsoDate(), []);
  const [data, setData] = useState<HrData | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [attention, setAttention] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    if (!ownerId) return;
    try {
      const next = await fetchHrData(ownerId);
      if (mine !== seq.current) return;
      setData(next);
      setFailed(false);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
  }, [ownerId]);

  useEffect(() => {
    setData(null); // never show one account's rows under another
    void load();
  }, [load]);

  const rows = useMemo(() => (data ? buildMatrix(data.employees, data.documents, today) : []), [data, today]);
  const summary = useMemo(() => summarizeMatrix(rows), [rows]);
  const needle = query.trim().toLocaleLowerCase(language);
  const visible = rows.filter(
    (r) => (!attention || needsAttention(r)) && r.employee.full_name.toLocaleLowerCase(language).includes(needle),
  );
  const date = (iso: string) =>
    new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

  let body;
  if (!isOwner) body = <EmptyState icon={Lock} title={t('ownerOnly')} />;
  else if (failed && !data)
    body = <EmptyState icon={AlertTriangle} title={t('errorTitle')} action={{ label: t('retry'), onClick: () => void load() }} />;
  else if (!data)
    body = (
      <div className="space-y-6" aria-busy="true">
        <SkeletonStatGrid count={4} />
        <SkeletonCardList count={3} />
      </div>
    );
  else if (rows.length === 0) body = <EmptyState icon={Users} title={t('emptyTitle')} description={t('emptyBody')} />;
  else
    body = (
      <div className="space-y-4">
        {failed && <p role="status" className="rounded-xl border border-warning/30 bg-warning-subtle p-3 text-sm text-text-primary">{t('stale')}</p>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(['people', 'expired', 'expiring', 'requested'] as const).map((k) => (
            <StatTile key={k} label={t(`stats.${k}`)} value={summary[k]} tone={k === 'expired' ? 'alert' : 'default'} />
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search')}
            aria-label={t('search')}
            className="focus-ring min-h-[44px] w-full rounded-xl border border-border bg-bg-primary px-4 text-base text-text-primary sm:max-w-xs"
          />
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-text-primary">
            <input type="checkbox" checked={attention} onChange={(e) => setAttention(e.target.checked)} className="focus-ring h-4 w-4" />
            {t('attentionOnly')}
          </label>
        </div>
        {visible.length === 0 ? (
          <p role="status" className="text-sm text-text-secondary">{t('noMatch')}</p>
        ) : (
          <div className="focus-ring overflow-x-auto rounded-2xl border border-border" tabIndex={0} role="region" aria-label={t('title')}>
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-bg-tertiary text-text-secondary">
                <tr>
                  <th scope="col" className="px-4 py-3 text-start font-semibold">{t('employee')}</th>
                  {CREDENTIAL_TYPES.map((c) => <th key={c} scope="col" className="px-4 py-3 text-start font-semibold">{t(`type.${c}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {visible.map(({ employee, cells }) => (
                  <tr key={employee.id} className="border-t border-border">
                    <th scope="row" className="px-4 py-3 text-start font-semibold text-text-primary">{employee.full_name}</th>
                    {CREDENTIAL_TYPES.map((c) => (
                      <td key={c} className="px-4 py-3">
                        <Pill tone={TONE[cells[c].state]}>{t(`state.${cells[c].state}`)}</Pill>
                        {cells[c].expiresOn && <span className="mt-1 block text-xs text-text-secondary">{date(cells[c].expiresOn)}</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );

  return (
    <DashboardLayout activeLabel="Workforce">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-text-primary">
              <ShieldCheck size={22} className="text-accent" aria-hidden="true" /> {t('title')}
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-text-secondary">{t('subtitle')}</p>
          </div>
          {isOwner && <Link to="/dashboard/hr?tab=documents" className={LINK_CLASS}>{t('openHr')}</Link>}
        </header>
        {body}
        {ownerId && <SkillMatrix key={`skills-${ownerId}`} />}
        {ownerId && <HiringReport key={`hiring-${ownerId}`} ownerId={ownerId} />}
        {isOwner && (
          <nav aria-label={t('more')} className="flex flex-wrap gap-2">
            {LINKS.map(([key, to]) => <Link key={key} to={to} className={LINK_CLASS}>{t(`links.${key}`)}</Link>)}
          </nav>
        )}
      </div>
    </DashboardLayout>
  );
}
