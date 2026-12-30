import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { formatUsd } from '@/lib/usageLimits';

export function OverageCapCard({ rate }: { rate: number | null }) {
  const { user, isOwner } = useAuth();
  const { toast } = useToast();
  const { i18n } = useTranslation();
  const tr = (en: string, fa: string) => (i18n.language.startsWith('fa') ? fa : en);
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    void supabase.from('overage_caps').select('max_overage_minutes').maybeSingle().then(({ data, error }) => {
      if (cancelled) return;
      setValue(data ? String(data.max_overage_minutes) : '');
      setStatus(error ? 'error' : 'ready');
    });
    return () => { cancelled = true; };
  }, []);

  if (rate === null) return null;
  const minutes = value.trim() === '' ? null : Number(value);
  const valid = minutes === null || (Number.isInteger(minutes) && minutes >= 0 && minutes <= 100000);

  const save = async () => {
    if (!user || !valid) return;
    setStatus('saving');
    const { error } = minutes === null
      ? await supabase.from('overage_caps').delete().eq('account_id', user.id)
      : await supabase.from('overage_caps').upsert({ account_id: user.id, max_overage_minutes: minutes, updated_at: new Date().toISOString() });
    setStatus('ready');
    toast(error ? tr('Could not save the cap.', 'سقف ذخیره نشد.') : tr('Saved.', 'ذخیره شد.'), error ? 'error' : 'success');
  };

  return (
    <Card>
      <h2 className="text-base font-semibold text-text-primary">{tr('Overage cap', 'سقف اضافه‌مصرف')}</h2>
      <p className="mt-1 text-sm text-text-secondary">
        {tr(
          'Once reached, new calls go to your forwarding number. Without a forwarding number the AI keeps answering. Leave empty for no cap.',
          'با رسیدن به سقف، تماس‌های جدید به شماره‌ی انتقال شما می‌روند. بدون شماره‌ی انتقال، هوش مصنوعی همچنان پاسخ می‌دهد. خالی یعنی بدون سقف.',
        )}
      </p>
      {status === 'error' ? (
        <p role="alert" className="mt-3 text-sm text-danger">{tr('Could not load the cap.', 'سقف بارگذاری نشد.')}</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-text-primary">
            {tr('Extra minutes', 'دقیقه‌ی اضافه')}
            <input type="number" min={0} max={100000} step={1} value={value} disabled={!isOwner || status !== 'ready'}
              aria-invalid={!valid} onChange={(e) => setValue(e.target.value)}
              className="focus-ring w-28 rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary" />
          </label>
          {valid && minutes !== null && <span className="text-sm tabular-nums text-text-secondary">≈ {formatUsd(minutes * rate)}</span>}
          {isOwner && <Button onClick={save} disabled={!valid || status !== 'ready'}>{tr('Save', 'ذخیره')}</Button>}
        </div>
      )}
    </Card>
  );
}
