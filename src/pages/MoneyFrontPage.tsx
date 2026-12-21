import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SkeletonCardList } from '@/components/Skeleton';
import { formatCents } from '@/lib/invoices';
import { BUCKETS, fetchMoneyFront, type Bucket } from '@/lib/moneyFront';
import { MONEY_FRONT_NS } from '@/i18n/moneyFrontNamespace';

const FILL: Record<Bucket, string> = {
  current: 'bg-accent', d30: 'bg-warning/60', d60: 'bg-warning', d90: 'bg-danger/60', d90plus: 'bg-danger',
};
const action = 'focus-ring inline-flex min-h-11 items-center rounded-xl border border-border px-3 text-sm font-medium text-text-primary hover:bg-bg-tertiary';

export function MoneyFrontPage() {
  const { t } = useTranslation(MONEY_FRONT_NS);
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const canAccess = isOwner || permissions.can_view_billing;
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;

  const [data, setData] = useState<Awaited<ReturnType<typeof fetchMoneyFront>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(50);

  const load = useCallback(async () => {
    if (!ownerId || !canAccess) return;
    setFailed(false);
    try { setData(await fetchMoneyFront(ownerId)); } catch { setFailed(true); }
  }, [ownerId, canAccess]);
  useEffect(() => { void load(); }, [load]);

  const open = data?.open ?? [];
  const sum = (rows: typeof open) => rows.reduce((s, r) => s + r.balanceCents, 0);
  const total = sum(open);
  const q = query.trim().toLowerCase();
  const rows = open.filter((r) =>
    (!bucket || r.bucket === bucket) && `${r.customer_name} ${r.invoice_number ?? ''}`.toLowerCase().includes(q));

  let body;
  if (!canAccess) body = <Card><p className="text-text-secondary">{t('denied')}</p></Card>;
  else if (failed) body = (
    <Card>
      <p role="alert" className="mb-3 text-text-primary">{t('error')}</p>
      <Button onClick={() => void load()}>{t('retry')}</Button>
    </Card>
  );
  else if (!data) body = <div aria-busy="true" aria-label={t('loading')}><SkeletonCardList /></div>;
  else body = (
    <>
      <section className="mb-8">
        <p className="text-sm text-text-secondary">{t('outstanding')}</p>
        <p className="text-4xl font-semibold tabular-nums text-text-primary sm:text-5xl">{formatCents(total)}</p>
        {total > 0 && (
          <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {BUCKETS.map((b) => (
              <span key={b} className={FILL[b]} style={{ flexGrow: sum(open.filter((r) => r.bucket === b)) }} />
            ))}
          </div>
        )}
        <div role="group" aria-label={t('aging')} className="mt-3 flex flex-wrap gap-2">
          {[null, ...BUCKETS].map((b) => (
            <button key={b ?? 'all'} type="button" aria-pressed={bucket === b}
              onClick={() => { setBucket(b); setLimit(50); }}
              className={`${action} gap-2 aria-pressed:border-accent aria-pressed:bg-accent/10`}>
              {b && <span className={`h-2.5 w-2.5 rounded-full ${FILL[b]}`} aria-hidden="true" />}
              {t(b ?? 'all')}
              <span className="tabular-nums text-text-secondary">{formatCents(b ? sum(open.filter((r) => r.bucket === b)) : total)}</span>
            </button>
          ))}
        </div>
        <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
          <div><dt className="text-sm text-text-secondary">{t('overdue')}</dt>
            <dd className="text-xl font-semibold tabular-nums text-danger">{formatCents(sum(open.filter((r) => r.daysLate > 0)))}</dd></div>
          <div><dt className="text-sm text-text-secondary">{t('collected')}</dt>
            <dd className="text-xl font-semibold tabular-nums text-text-primary">{formatCents(data.collectedCents)}</dd></div>
        </dl>
      </section>

      <Input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(50); }} placeholder={t('search')} aria-label={t('search')} />

      {rows.length === 0 ? (
        <p className="py-12 text-center text-text-secondary">{t(open.length ? 'noMatch' : 'empty')}</p>
      ) : (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {rows.slice(0, limit).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <p className="truncate font-medium text-text-primary">{r.customer_name}</p>
                <p className="text-sm text-text-secondary">
                  <bdi>{r.invoice_number}</bdi>
                  <span className={`ms-3 ${r.daysLate ? 'text-danger' : ''}`}>{r.daysLate ? t('late', { days: r.daysLate }) : t('current')}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="me-2 font-semibold tabular-nums text-text-primary">{formatCents(r.balanceCents)}</span>
                {r.customer_phone && <a className={action} href={`tel:${r.customer_phone}`}>{t('call')}</a>}
                {r.customer_email && <a className={action} href={`mailto:${r.customer_email}`}>{t('email')}</a>}
                <Link className={action} to={`/dashboard/invoicing/${r.id}`}>{t('open')}</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > limit && <Button className="mt-4" onClick={() => setLimit((n) => n + 50)}>{t('more')}</Button>}
    </>
  );

  return (
    <DashboardLayout activeLabel="Money front">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-text-primary">{t('title')}</h1>
        <p className="mt-1 text-sm text-text-secondary">{t('lead')}</p>
      </header>
      {body}
    </DashboardLayout>
  );
}
