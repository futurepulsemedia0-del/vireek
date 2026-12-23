import { useTranslation } from 'react-i18next';
import { OVERVIEW_STYLES, setOverviewStyle, useOverviewStyle, type OverviewStyleId } from '@/lib/overviewStyle';

export function OverviewStyleSelect() {
  const style = useOverviewStyle();
  const { t } = useTranslation('dashboard');
  return (
    <label className="flex items-center justify-between gap-3 px-2.5 pb-1.5 text-xs text-text-muted">
      <span>{t('nav.overviewStyle', { defaultValue: 'Overview style' })}</span>
      <select
        value={style}
        onChange={(e) => setOverviewStyle(e.target.value as OverviewStyleId)}
        className="focus-ring min-w-0 rounded-lg border border-border bg-bg-primary px-2 py-1 text-sm text-text-primary [@media(pointer:coarse)]:min-h-11"
      >
        {OVERVIEW_STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
    </label>
  );
}
