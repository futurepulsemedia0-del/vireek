import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import type { DqCheck } from '@/lib/dataQuality';

export interface Dismissal { check_kind: DqCheck['kind']; reason: string; affected_count: number }

/** Hidden only while the problem has not grown since it was dismissed. */
export function isDismissed(check: Pick<DqCheck, 'kind' | 'count'>, rows: readonly Dismissal[]): boolean {
  return rows.some((r) => r.check_kind === check.kind && check.count <= r.affected_count);
}

const TEXT = {
  en: { dismiss: 'Dismiss with reason', hint: 'Reason (at least 3 characters)', save: 'Dismiss', restore: 'Restore', list: 'Dismissed', fail: 'Could not save. Try again.', note: 'Returns if more records are affected. The score does not change.' },
  fa: { dismiss: 'نادیده گرفتن با دلیل', hint: 'دلیل (حداقل ۳ نویسه)', save: 'نادیده بگیر', restore: 'بازگرداندن', list: 'نادیده‌گرفته‌شده', fail: 'ذخیره نشد. دوباره تلاش کنید.', note: 'اگر رکوردهای بیشتری درگیر شوند برمی‌گردد. امتیاز تغییر نمی‌کند.' },
};

export function useDismissals(enabled: boolean) {
  const { toast } = useToast();
  const [rows, setRows] = useState<Dismissal[]>([]);
  const [saving, setSaving] = useState(false);

  // If loading fails, rows stay empty, so every issue stays visible.
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('data_quality_dismissals').select('check_kind, reason, affected_count');
    if (!error) setRows((data ?? []) as Dismissal[]);
  }, []);
  useEffect(() => { if (enabled) void load(); }, [enabled, load]);

  const run = async (op: () => PromiseLike<{ error: unknown }>, fa: boolean) => {
    setSaving(true);
    try {
      const { error } = await op();
      if (error) throw error;
      await load();
    } catch { toast(TEXT[fa ? 'fa' : 'en'].fail, 'error'); } finally { setSaving(false); }
  };

  const dismiss = async (check: DqCheck, reason: string, fa: boolean) => {
    const { data } = await supabase.auth.getUser();
    await run(() => supabase.from('data_quality_dismissals').upsert(
      { check_kind: check.kind, reason: reason.trim(), affected_count: check.count, dismissed_by: data.user?.id, dismissed_at: new Date().toISOString() },
      { onConflict: 'account_owner_id,check_kind' },
    ), fa);
  };
  const restore = (kind: DqCheck['kind'], fa: boolean) => run(() => supabase.from('data_quality_dismissals').delete().eq('check_kind', kind), fa);

  return { rows, saving, dismiss, restore };
}
type Api = ReturnType<typeof useDismissals>;

export function DismissForm({ check, api, fa }: { check: DqCheck; api: Api; fa: boolean }) {
  const [reason, setReason] = useState('');
  const t = TEXT[fa ? 'fa' : 'en'];
  return (
    <details className="mt-3 text-xs text-text-secondary">
      <summary className="focus-ring cursor-pointer">{t.dismiss}</summary>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} aria-label={t.hint} placeholder={t.hint} className="focus-ring mt-2 w-full rounded-lg border border-border bg-bg-primary p-2 text-sm text-text-primary" />
      <p className="my-1">{t.note}</p>
      <button type="button" disabled={api.saving || reason.trim().length < 3} onClick={() => void api.dismiss(check, reason, fa)} className="focus-ring rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-50">{t.save}</button>
    </details>
  );
}

export function DismissedList({ checks, api, fa, label }: { checks: DqCheck[]; api: Api; fa: boolean; label: (c: DqCheck) => string }) {
  const hidden = checks.filter((c) => isDismissed(c, api.rows));
  const t = TEXT[fa ? 'fa' : 'en'];
  if (!hidden.length) return null;
  return (
    <details className="rounded-xl border border-border p-3 text-xs text-text-secondary">
      <summary className="focus-ring cursor-pointer">{t.list} ({hidden.length})</summary>
      <ul>
        {hidden.map((c) => (
          <li key={c.kind} className="mt-2 flex items-start gap-2">
            <span className="min-w-0 flex-1 break-words"><span className="block text-text-primary">{label(c)}</span>{api.rows.find((r) => r.check_kind === c.kind)?.reason}</span>
            <button type="button" disabled={api.saving} onClick={() => void api.restore(c.kind, fa)} className="focus-ring underline">{t.restore}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
