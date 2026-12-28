import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { DataHealth } from '@/lib/dataQuality';

export interface Snapshot { day: string; score: number; counts: Record<string, number> }

/** Latest snapshot against the newest one that is at least 7 days older. `rows` are newest first. */
export function compareWeek(rows: readonly Snapshot[]): { latest: Snapshot; previous: Snapshot } | null {
  const latest = rows[0];
  if (!latest) return null;
  const cutoff = new Date(Date.parse(latest.day) - 7 * 86_400_000).toISOString().slice(0, 10);
  const previous = rows.find((r) => r.day <= cutoff);
  return previous ? { latest, previous } : null;
}

/** Saves today's snapshot after a scan. History only grows on days the page is opened. */
export function useSnapshot(health: DataHealth | null) {
  useEffect(() => {
    if (!health) return;
    void supabase.from('data_quality_snapshots').upsert(
      { day: health.generatedAt.slice(0, 10), score: health.score, counts: Object.fromEntries(health.checks.map((c) => [c.kind, c.count])) },
      { onConflict: 'account_owner_id,day' },
    ).then(({ error }) => { if (error) console.warn('Data quality snapshot not saved', error.message); });
  }, [health]);
}

const TEXT = {
  en: { score: 'Health score', since: 'Change from {a} to {b}', wait: 'The report appears once there are two scans at least 7 days apart.', fail: 'Could not load the report.', clean: 'No affected records in either scan.' },
  fa: { score: 'امتیاز سلامت', since: 'تغییر از {a} تا {b}', wait: 'گزارش وقتی ساخته می‌شود که دو بررسی با فاصله‌ی دست‌کم ۷ روز ثبت شده باشد.', fail: 'گزارش بارگذاری نشد.', clean: 'در هیچ‌کدام از دو بررسی رکوردی درگیر نبود.' },
};

export function DataWeeklyReport({ fa, labels }: { fa: boolean; labels: (kind: string) => string }) {
  const t = TEXT[fa ? 'fa' : 'en'];
  const [rows, setRows] = useState<Snapshot[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void supabase.from('data_quality_snapshots').select('day, score, counts').order('day', { ascending: false }).limit(60)
      .then(({ data, error }) => (error ? setFailed(true) : setRows((data ?? []) as Snapshot[])));
  }, []);

  if (failed) return <p role="alert" className="text-sm text-danger">{t.fail}</p>;
  if (!rows) return <div className="h-32 animate-pulse rounded-xl bg-bg-tertiary motion-reduce:animate-none" />;
  const week = compareWeek(rows);
  if (!week) return <p className="text-sm text-text-secondary">{t.wait}</p>;
  const { latest, previous } = week;
  const kinds = [...new Set([...Object.keys(previous.counts), ...Object.keys(latest.counts)])];
  const line = (name: string, was: number, now: number, higherIsBetter: boolean) => (
    <li key={name} className="flex justify-between gap-3 py-2 text-sm">
      <span className="text-text-primary">{name}</span>
      <span dir="ltr" className={`tabular-nums ${now === was ? 'text-text-secondary' : (now > was) === higherIsBetter ? 'text-success' : 'text-warning'}`}>{was} → {now}</span>
    </li>
  );
  return (
    <div className="rounded-xl border border-border bg-bg-secondary p-4">
      <p className="text-xs text-text-secondary">{t.since.replace('{a}', previous.day).replace('{b}', latest.day)}</p>
      <ul className="mt-2 divide-y divide-border">
        {line(t.score, previous.score, latest.score, true)}
        {kinds.map((k) => line(labels(k), previous.counts[k] ?? 0, latest.counts[k] ?? 0, false))}
      </ul>
      {!kinds.length && <p className="text-xs text-text-muted">{t.clean}</p>}
    </div>
  );
}
