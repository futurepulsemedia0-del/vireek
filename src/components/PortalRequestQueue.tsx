import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { supabase } from '@/lib/supabase';

const STATUS = { new: ['New', 'جدید'], contacted: ['Contacted', 'تماس گرفته شد'], resolved: ['Resolved', 'انجام شد'] } as const;
type Status = keyof typeof STATUS;
type Request = {
  id: string; lead_id: string | null; service_type: string | null; message: string | null;
  status: Status; created_at: string; customers: { name: string } | null;
};

export function PortalRequestQueue({ owner }: { owner: string }) {
  const { i18n } = useTranslation();
  const fa = !!i18n.language?.startsWith('fa');
  const t = (en: string, f: string) => (fa ? f : en);
  const [filter, setFilter] = useState<Status>('new');
  const [rows, setRows] = useState<Request[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    setRows(null);
    setError('');
    const { data, error: e } = await supabase.from('portal_requests')
      .select('id, lead_id, service_type, message, status, created_at, customers(name)')
      .eq('user_id', owner).eq('status', filter)
      .order('created_at', { ascending: filter !== 'resolved' }).limit(50);
    if (!isCurrent()) return;
    if (e) setError(t('Could not load requests.', 'درخواست‌ها بارگذاری نشدند.'));
    setRows((data ?? []) as unknown as Request[]);
  }, [owner, filter]);

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [load]);

  const move = async (id: string, status: Status) => {
    setBusy(id);
    setError('');
    const { data, error: e } = await supabase.from('portal_requests').update({ status })
      .eq('id', id).eq('user_id', owner).select('id');
    setBusy('');
    if (e || !data?.length) setError(t('Status was not changed.', 'وضعیت تغییر نکرد.'));
    else setRows((all) => all?.filter((r) => r.id !== id) ?? null);
  };

  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold text-text-primary">{t('Customer requests', 'درخواست‌های مشتریان')}</h2>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(STATUS) as Status[]).map((s) => (
          <Button key={s} size="sm" variant={filter === s ? 'primary' : 'secondary'} aria-pressed={filter === s}
            onClick={() => setFilter(s)}>{STATUS[s][fa ? 1 : 0]}</Button>
        ))}
        <Button size="sm" variant="secondary" onClick={() => void load()}>{t('Refresh', 'تازه‌سازی')}</Button>
      </div>
      {error && <p role="alert" className="text-sm text-text-primary">{error}</p>}
      {rows === null && <p role="status" className="text-sm text-text-primary">{t('Loading…', 'در حال بارگذاری…')}</p>}
      {rows?.length === 0 && !error && <p className="text-sm text-text-primary">{t('No requests here.', 'درخواستی نیست.')}</p>}
      <ul>
        {rows?.map((r) => (
          <li key={r.id} className="space-y-2 border-b border-border py-3 text-sm text-text-primary last:border-0">
            <p className="font-semibold">{r.customers?.name ?? t('Deleted customer', 'مشتری حذف‌شده')} · {r.service_type ?? t('Service', 'خدمت')}</p>
            {r.message && <p dir="auto" className="whitespace-pre-wrap break-words">{r.message}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <time dateTime={r.created_at} className="me-auto text-xs">{new Date(r.created_at).toLocaleString(i18n.language)}</time>
              {r.lead_id && <Link to={`/dashboard/leads/${r.lead_id}`} className="text-accent underline">{t('Open lead', 'دیدن سرنخ')}</Link>}
              {(Object.keys(STATUS) as Status[]).filter((s) => s !== r.status).map((s) => (
                <Button key={s} size="sm" variant="secondary" disabled={busy === r.id} onClick={() => void move(r.id, s)}>
                  {STATUS[s][fa ? 1 : 0]}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
