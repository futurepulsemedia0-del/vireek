import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useWorkforceT } from '@/i18n/workforceNamespace';
import { localIsoDate } from '@/lib/hrOnboarding';
import { supabase } from '@/lib/supabase';
import { costPerHireCents, parseAmountCents } from '@/lib/workforceCost';
import { WINDOW_DAYS } from '@/lib/workforceHiring';

interface Cost { id: string; spent_on: string; amount_cents: number; note: string | null }
const FIELD = 'focus-ring min-h-[44px] rounded-xl border border-border bg-bg-primary px-3 text-base text-text-primary';

export function HiringCosts({ ownerId, hires }: { ownerId: string; hires: number }) {
  const { t, language } = useWorkforceT();
  const [costs, setCosts] = useState<Cost[] | null>(null);
  const [error, setError] = useState<'load' | 'save' | 'invalid' | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false); // blocks a double submit before React re-renders
  const today = localIsoDate();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
    const res = await supabase
      .from('workforce_hiring_costs')
      .select('id, spent_on, amount_cents, note')
      .eq('user_id', ownerId)
      .gte('spent_on', since)
      .order('spent_on', { ascending: false })
      .limit(1000);
    if (res.error) return setError('load');
    setCosts((res.data ?? []) as Cost[]);
    setError(null);
  }, [ownerId]);

  useEffect(() => { void load(); }, [load]);

  const mutate = async (run: () => PromiseLike<{ error: unknown }>, done?: () => void) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const { error: failed } = await run();
      if (failed) throw failed;
      done?.();
      await load();
    } catch {
      setError('save');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseAmountCents(amount);
    if (cents === null || !date || date > today) return setError('invalid');
    void mutate(
      () => supabase.from('workforce_hiring_costs').insert({ user_id: ownerId, spent_on: date, amount_cents: cents, note: note.trim() || null }),
      () => { setAmount(''); setNote(''); },
    );
  };

  const money = (cents: number) => new Intl.NumberFormat(language, { style: 'currency', currency: 'USD' }).format(cents / 100);
  const total = (costs ?? []).reduce((sum, c) => sum + c.amount_cents, 0);
  const each = costPerHireCents(total, hires);

  return (
    <div className="space-y-3 rounded-2xl border border-border p-4">
      <h3 className="font-semibold text-text-primary">{t('cost.title')}</h3>
      {costs && (
        <p className="text-sm text-text-secondary">
          {t('cost.total')}: <strong className="text-text-primary">{money(total)}</strong>
          {' · '}{t('cost.perHire')}: <strong className="text-text-primary">{each === null ? '—' : money(each)}</strong>
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row" noValidate>
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} aria-label={t('cost.date')} className={FIELD} />
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={t('cost.amount')} placeholder={t('cost.amount')} className={FIELD} />
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} aria-label={t('cost.note')} placeholder={t('cost.note')} className={`${FIELD} flex-1`} />
        <button type="submit" disabled={busy || !costs} className={`${FIELD} font-semibold disabled:opacity-50`}>{t('cost.add')}</button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-text-primary">
          {t(`cost.error.${error}`)}{' '}
          {error === 'load' && <button type="button" onClick={() => void load()} className="focus-ring rounded font-semibold underline">{t('retry')}</button>}
        </p>
      )}
      <ul className="divide-y divide-border">
        {costs?.map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2 text-sm text-text-primary">
            <span dir="ltr">{c.spent_on}</span>
            <span className="font-semibold">{money(c.amount_cents)}</span>
            <span className="flex-1 break-words text-text-secondary">{c.note}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void mutate(() => supabase.from('workforce_hiring_costs').delete().eq('id', c.id))}
              aria-label={`${t('cost.remove')} ${c.spent_on} ${money(c.amount_cents)}`}
              className="focus-ring min-h-[44px] rounded px-2 underline"
            >
              {t('cost.remove')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
