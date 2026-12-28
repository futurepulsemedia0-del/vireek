import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';

export function PriceTestForm({ fa, onCreated }: { fa: boolean; onCreated: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const field = 'rounded-lg border border-border bg-background px-3 py-2 text-sm';

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    const { error } = await supabase.from('price_tests').insert({
      service_type: String(values.get('service')).trim(),
      test_price: Number(values.get('price')),
      days: Number(values.get('days')),
    });
    setBusy(false);
    setFailed(Boolean(error));
    if (!error) {
      form.reset();
      onCreated();
    }
  }

  const service = fa ? 'نوع خدمت' : 'Service type';
  const price = fa ? 'قیمت آزمایشی (USD)' : 'Test price (USD)';
  const days = fa ? 'مدت (روز)' : 'Days';
  return (
    <form onSubmit={submit} dir={fa ? 'rtl' : 'ltr'} className="mt-4 flex flex-wrap items-center gap-2">
      <input name="service" required maxLength={80} placeholder={service} aria-label={service} className={field} />
      <input name="price" type="number" required min="1" step="0.01" placeholder={price} aria-label={price} className={field} />
      <input name="days" type="number" required min="7" max="90" defaultValue={21} aria-label={days} className={field} />
      <button disabled={busy} className={`${field} font-medium`}>{fa ? 'شروع آزمون قیمت' : 'Start price test'}</button>
      {failed && <span role="alert" className="text-sm text-destructive">{fa ? 'ذخیره نشد' : 'Could not save'}</span>}
    </form>
  );
}
