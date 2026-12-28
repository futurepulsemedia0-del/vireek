import { useJobsText } from '@/components/jobs/useJobsText';

const SECTIONS = [
  ['notifications', 'Notifications'],
  ['regional', 'Regional'],
  ['push', 'Push'],
  ['briefing', 'Daily briefing'],
  ['summaries', 'Call summaries'],
] as const;

export function SettingsJumpNav() {
  const { tr, dir } = useJobsText();
  const go = (id: string) => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };
  return (
    <nav dir={dir} aria-label={tr('Settings sections')} className="sticky top-0 z-10 mb-4 flex gap-1 overflow-x-auto border-b border-border bg-bg-primary py-2">
      {SECTIONS.map(([id, label]) => (
        <button key={id} type="button" onClick={() => go(id)} className="focus-ring whitespace-nowrap rounded-lg px-3 py-1.5 text-sm text-text-secondary hover:bg-bg-tertiary hover:text-text-primary">
          {tr(label)}
        </button>
      ))}
    </nav>
  );
}
