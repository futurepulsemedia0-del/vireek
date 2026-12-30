import { useEffect, useState } from 'react';

export const SIMS = ['normal', 'loading', 'error', 'empty', 'offline', 'stale'] as const;
export type Sim = (typeof SIMS)[number];

/** Development builds only. Toggle with Alt+D. */
export function DevPanel({ sim, onChange }: { sim: Sim; onChange: (s: Sim) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.code === 'KeyD') { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!open) return null;
  return (
    <aside aria-label="Dev" className="fixed bottom-4 end-4 z-50 space-y-2 rounded-xl border border-border bg-surface p-3 text-xs text-text-primary">
      <b>Dev (Alt+D)</b>
      <select aria-label="State" value={sim} onChange={(e) => onChange(e.target.value as Sim)} className="block min-h-11 rounded-lg border border-border bg-transparent px-2">
        {SIMS.map((s) => <option key={s}>{s}</option>)}
      </select>
    </aside>
  );
}
