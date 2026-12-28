import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { fetchBrandSettings } from '@/lib/branding';
import { supabase } from '@/lib/supabase';

type Customer = { id: string; name: string; portal_token: string };

/** WCAG contrast of a #RRGGBB color against white text. */
function contrastOnWhite(hex: string): number | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

export function PortalStudioExtras({ owner, canEdit }: { owner: string; canEdit: boolean }) {
  const { i18n } = useTranslation();
  const t = (en: string, fa: string) => (i18n.language?.startsWith('fa') ? fa : en);
  const [color, setColor] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Customer[]>([]);
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetchBrandSettings(owner)
      .then((b) => active && setColor(b?.primary_color ?? ''))
      .catch(() => undefined);
    return () => { active = false; };
  }, [owner]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.from('customers').select('id, name, portal_token')
        .eq('user_id', owner).ilike('name', `%${query.trim()}%`).order('name').limit(10);
      if (!active) return;
      if (error) setMessage(t('Could not load customers.', 'مشتریان بارگذاری نشدند.'));
      else setRows((data ?? []) as Customer[]);
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [owner, query]);

  const link = (c: Customer) => `${window.location.origin}/portal/${c.portal_token}`;

  const copy = async (c: Customer) => {
    try {
      await navigator.clipboard.writeText(link(c));
      setMessage(t('Link copied.', 'لینک کپی شد.'));
    } catch {
      setMessage(link(c));
    }
  };

  const rotate = async (c: Customer) => {
    setBusy(true);
    const token = crypto.randomUUID();
    const { data, error } = await supabase.from('customers').update({ portal_token: token })
      .eq('id', c.id).eq('user_id', owner).select('id');
    setBusy(false);
    setConfirming(null);
    if (error || !data?.length) {
      setMessage(t('Link was not replaced.', 'لینک عوض نشد.'));
      return;
    }
    setRows((all) => all.map((r) => (r.id === c.id ? { ...r, portal_token: token } : r)));
    setMessage(t('New link created. The old one no longer works.', 'لینک جدید ساخته شد و لینک قبلی دیگر کار نمی‌کند.'));
  };

  const ratio = contrastOnWhite(color);

  return (
    <div className="space-y-4">
      {ratio !== null && ratio < 4.5 && (
        <p role="alert" className="rounded-control border border-border bg-bg-tertiary p-3 text-sm text-text-primary">
          {t('Your brand color is hard to read behind white text', 'متن سفید روی رنگ برند شما خوانا نیست')} ({ratio.toFixed(1)}:1).
        </p>
      )}
      <Card className="space-y-3 p-4">
        <h2 className="font-semibold text-text-primary">{t('Customer links', 'لینک مشتریان')}</h2>
        <Input value={query} onChange={(e) => setQuery(e.target.value)}
          aria-label={t('Search customers', 'جستجوی مشتری')} placeholder={t('Search customers', 'جستجوی مشتری')} />
        <p role="status" className="break-all text-sm text-text-primary">{message}</p>
        {rows.length === 0 && <p className="text-sm text-text-primary">{t('No customers found.', 'مشتری‌ای پیدا نشد.')}</p>}
        <ul>
          {rows.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 border-b border-border py-2 last:border-0">
              <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{c.name}</span>
              <Button size="sm" variant="secondary" onClick={() => void copy(c)}>{t('Copy', 'کپی')}</Button>
              <a href={link(c)} target="_blank" rel="noreferrer" className="text-sm text-accent underline">{t('View as customer', 'دیدن به‌جای مشتری')}</a>
              {canEdit && (confirming === c.id ? (
                <>
                  <Button size="sm" disabled={busy} onClick={() => void rotate(c)}>{t('Confirm: old link stops', 'تأیید: لینک قبلی باطل شود')}</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirming(null)}>{t('Cancel', 'انصراف')}</Button>
                </>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setConfirming(c.id)}>{t('New link', 'لینک جدید')}</Button>
              ))}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
