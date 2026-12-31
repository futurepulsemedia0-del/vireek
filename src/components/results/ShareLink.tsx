import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';

export function ShareLink({ month, timezone, currency }: { month: string; timezone: string; currency: string }) {
  const fa = useTranslation().i18n.language.startsWith('fa');
  const tr = (en: string, f: string) => (fa ? f : en);
  const [days, setDays] = useState(30);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const create = async () => {
    setBusy(true); setNote('');
    const { data, error } = await supabase.rpc('value_share_create', { p_month: `${month.slice(0, 7)}-01`, p_timezone: timezone, p_currency: currency, p_days: days });
    setBusy(false);
    if (error || !data) { setNote(tr('Could not create the link.', 'ساخت لینک ممکن نشد.')); return; }
    setUrl(`${window.location.origin}/shared/value#${data as string}`);
  };
  const revoke = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('value_share_revoke_all');
    setBusy(false);
    if (!error) setUrl('');
    setNote(error ? tr('Could not revoke.', 'لغو ممکن نشد.') : tr('All links are revoked.', 'همه لینک‌ها لغو شدند.'));
  };

  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4 text-sm">
      <p className="text-text-secondary">{tr('The link shows your company name and totals as of now.', 'لینک نام شرکت و جمع‌های همین لحظه را نشان می‌دهد.')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-text-secondary">{tr('Expires', 'انقضا')}{' '}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-border bg-bg-secondary px-2 py-1 text-text-primary">
            <option value={7}>{tr('7 days', '۷ روز')}</option>
            <option value={30}>{tr('30 days', '۳۰ روز')}</option>
          </select>
        </label>
        <Button size="sm" disabled={busy} onClick={() => void create()}>{tr('Create link', 'ساخت لینک')}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void revoke()}>{tr('Revoke all links', 'لغو همه لینک‌ها')}</Button>
      </div>
      {url && <input readOnly dir="ltr" value={url} aria-label={tr('Share link', 'لینک اشتراک')} onFocus={(e) => e.target.select()} className="w-full rounded-lg border border-border bg-bg-tertiary p-2 text-text-primary" />}
      {note && <p role="status" className="text-text-secondary">{note}</p>}
    </div>
  );
}
