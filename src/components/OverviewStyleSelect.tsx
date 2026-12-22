import { OVERVIEW_STYLES, setOverviewStyle, useOverviewStyle, type OverviewStyleId } from '@/lib/overviewStyle';

export function OverviewStyleSelect() {
  const style = useOverviewStyle();
  return (
    <label className="flex items-center justify-between gap-3 px-2.5 pb-1.5 text-xs text-text-muted">
      <span>Overview style</span>
      <select
        value={style}
        onChange={(e) => setOverviewStyle(e.target.value as OverviewStyleId)}
        className="rounded-md border border-border bg-background px-2 py-1 text-sm"
      >
        {OVERVIEW_STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
    </label>
  );
}
