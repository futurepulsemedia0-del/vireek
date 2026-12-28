import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const EN = { confirm: "Confirm tomorrow's load", done: "Tomorrow's load is confirmed", err: 'Could not check or save the confirmation.', retry: 'Retry' };
const FA: typeof EN = { confirm: 'تأیید بارگیری فردا', done: 'بارگیری فردا تأیید شده است', err: 'بررسی یا ذخیره‌ی تأیید انجام نشد.', retry: 'تلاش دوباره' };

export function LoadConfirm({ truckId }: { truckId: string }) {
  const t = document.documentElement.lang.startsWith('fa') ? FA : EN;
  const [state, setState] = useState<'loading' | 'open' | 'done' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  useEffect(() => {
    let live = true;
    setState('loading');
    supabase.from('truck_load_confirmations').select('id').eq('location_id', truckId).eq('service_date', day).limit(1)
      .then(({ data, error }) => live && setState(error ? 'error' : data?.length ? 'done' : 'open'));
    return () => { live = false; };
  }, [truckId, day, attempt]);

  const save = async () => {
    setState('loading');
    const { error } = await supabase.from('truck_load_confirmations').insert({ location_id: truckId, service_date: day });
    // 23505: someone already confirmed it. Re-read so a truck switch cannot show a stale result.
    if (error && error.code !== '23505') setState('error');
    else setAttempt((n) => n + 1);
  };

  if (state === 'error') return <p role="alert" className="text-warning">{t.err} <button className="underline" onClick={() => setAttempt((n) => n + 1)}>{t.retry}</button></p>;
  if (state === 'done') return <p role="status" className="text-success">{t.done}</p>;
  return <button className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-bg-secondary disabled:opacity-50" disabled={state === 'loading'} onClick={save}>{t.confirm}</button>;
}
