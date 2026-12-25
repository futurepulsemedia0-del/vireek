import { useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { runThemeTransition } from '@/lib/themeTransition';

const OPTIONS = [
  { value: 'system', icon: Monitor, fallback: 'System' },
  { value: 'light', icon: Sun, fallback: 'Light' },
  { value: 'dark', icon: Moon, fallback: 'Dark' },
] as const;

/** Tiny system / light / dark pill for the black footer panel (on-inverse tokens only). */
export function FooterThemeSwitcher() {
  const { preference, setThemePreference } = useTheme();
  const { t } = useTranslation('dashboard');
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const apply = (value: ThemePreference, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    runThemeTransition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, () => setThemePreference(value));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const step =
      e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
        ? 1
        : e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + OPTIONS.length) % OPTIONS.length;
    const el = refs.current[next];
    if (!el) return;
    el.focus();
    apply(OPTIONS[next].value, el);
  };

  return (
    <div
      role="radiogroup"
      aria-label={t('nav.theme.label', { defaultValue: 'Theme' })}
      className="inline-flex items-center gap-0.5 rounded-full border border-on-inverse/15 p-0.5"
    >
      {OPTIONS.map(({ value, icon: Icon, fallback }, index) => {
        const active = preference === value;
        const label = t(`nav.theme.${value}`, { defaultValue: fallback });
        return (
          <button
            key={value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            tabIndex={active ? 0 : -1}
            onClick={(e: MouseEvent<HTMLButtonElement>) => apply(value, e.currentTarget)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={`focus-ring inline-flex h-6 min-h-0 w-6 items-center justify-center rounded-full border transition-colors ${
              active ? 'border-on-inverse/25 bg-on-inverse/10 text-on-inverse' : 'border-transparent text-on-inverse-muted hover:text-on-inverse'
            }`}
          >
            <Icon className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
