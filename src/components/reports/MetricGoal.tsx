import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';

interface Props { ownerId: string; metricId: string; period: string; value: number | null; percent: boolean }

export function MetricGoal({ ownerId, metricId, period, value, percent }: Props) {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const tx = (en: string, f: string) => (fa ? f : en);
  const [target, setTarget] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState(false);
  const scale = percent ? 100 : 1; // ratios are stored as 0..1 and typed as 0..100

  useEffect(() => {
    let live = true;
    setTarget(null);
    setDraft('');
    void supabase.from('metric_goals').select('target').match({ user_id: ownerId, metric_id: metricId, period }).maybeSingle()
      .then(({ data, error: failed }) => {
        if (!live) return;
        setError(Boolean(failed));
        if (data) { setTarget(Number(data.target)); setDraft(String(Number((Number(data.target) * scale).toFixed(2)))); }
      });
    return () => { live = false; };
  }, [ownerId, metricId, period, scale]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const next = Number(draft) / scale;
    if (!Number.isFinite(next) || next <= 0) return;
    const { error: failed } = await supabase.from('metric_goals').upsert({ user_id: ownerId, metric_id: metricId, period, target: next });
    setError(Boolean(failed));
    if (!failed) setTarget(next);
  };

  return (
    <form onSubmit={save} className="mt-3 space-y-2">
      <div className="flex gap-2">
        <input type="number" min="0" step="any" value={draft} onChange={(e) => setDraft(e.target.value)}
          aria-label={tx('Goal', 'هدف')} placeholder={percent ? tx('Goal %', 'هدف ٪') : tx('Goal', 'هدف')}
          className="focus-ring min-h-11 w-full min-w-0 rounded-lg border border-border bg-bg-secondary px-3 text-sm text-text-primary" />
        <button type="submit" className="focus-ring min-h-11 rounded-lg border border-border px-3 text-sm text-text-primary">{tx('Save', 'ذخیره')}</button>
      </div>
      {target !== null && value !== null && (
        <progress className="h-2 w-full accent-accent" max={target} value={Math.min(value, target)} aria-label={tx('Progress to goal', 'پیشرفت تا هدف')} />
      )}
      {error && <p role="alert" className="text-xs text-text-primary">{tx('Goal could not be loaded or saved.', 'هدف بارگذاری یا ذخیره نشد.')}</p>}
    </form>
  );
}
