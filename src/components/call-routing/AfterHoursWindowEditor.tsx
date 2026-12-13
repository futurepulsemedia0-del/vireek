import { useCallRoutingT } from '@/i18n/callRoutingLiveNamespace';
import {
  WINDOW_DAYS,
  WINDOW_DAYS_DISPLAY,
  createDefaultWindow,
  windowIssue,
  type AfterHoursWindow,
  type DayKey,
} from '@/lib/callRoutingWindow';
import type { RoutingRule } from '@/lib/callRouting';

const TIME_CLASS =
  'focus-ring rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary transition-colors focus-visible:border-accent';

/** Localised short weekday name. 2024-01-07 is a Sunday, so WINDOW_DAYS index i maps to Jan 7 + i. */
function dayLabel(day: DayKey, language: string): string {
  const date = new Date(Date.UTC(2024, 0, 7 + WINDOW_DAYS.indexOf(day)));
  try {
    return new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(date);
  } catch {
    return day;
  }
}

interface Props {
  rule: RoutingRule;
  onChange: (rule: RoutingRule) => void;
}

export function AfterHoursWindowEditor({ rule, onChange }: Props) {
  const { t, language } = useCallRoutingT();
  if (rule.kind !== 'hours') return null;

  const win = rule.window;
  const set = (next: AfterHoursWindow | null) => onChange({ ...rule, window: next });
  const toggleDay = (day: DayKey) => {
    if (!win) return;
    const has = win.days.includes(day);
    set({ ...win, days: has ? win.days.filter((d) => d !== day) : [...win.days, day] });
  };
  const issue = win ? windowIssue(win) : null;
  const checkId = `window-enable-${rule.id}`;

  return (
    <fieldset className="space-y-3 rounded-xl border border-border p-3">
      <legend className="px-1 text-xs font-semibold text-text-primary">{t('window.title')}</legend>
      <div className="flex items-start gap-2">
        <input
          id={checkId}
          type="checkbox"
          className="focus-ring mt-0.5 h-4 w-4 rounded border-border"
          checked={win !== null}
          onChange={(e) => set(e.target.checked ? createDefaultWindow() : null)}
        />
        <label htmlFor={checkId} className="text-sm text-text-primary">
          {t('window.enable')}
        </label>
      </div>
      <p className="text-xs text-text-secondary">{t('window.help')}</p>

      {win && (
        <>
          <div>
            <p className="mb-1 text-xs font-medium text-text-secondary">{t('window.days')}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('window.days')}>
              {WINDOW_DAYS_DISPLAY.map((day) => {
                const on = win.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day)}
                    className={`focus-ring rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-secondary hover:text-text-primary'}`}
                  >
                    {dayLabel(day, language)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor={`window-from-${rule.id}`} className="mb-1 block text-xs font-medium text-text-secondary">
                {t('window.from')}
              </label>
              <input id={`window-from-${rule.id}`} type="time" className={TIME_CLASS} value={win.from} onChange={(e) => set({ ...win, from: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`window-to-${rule.id}`} className="mb-1 block text-xs font-medium text-text-secondary">
                {t('window.to')}
              </label>
              <input id={`window-to-${rule.id}`} type="time" className={TIME_CLASS} value={win.to} onChange={(e) => set({ ...win, to: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-text-secondary">{t('window.overnight')}</p>
          {issue && (
            <p role="alert" className="text-xs font-medium text-error">
              {t(`window.error.${issue}`)}
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}
