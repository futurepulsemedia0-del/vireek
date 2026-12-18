import type { MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { useTheme } from '@/contexts/ThemeContext';
import { runThemeTransition } from '@/lib/themeTransition';
import './ThemeWaveToggle.css';

const SIZES = { sm: 'h-8 w-8', md: 'h-10 w-10' } as const;
const RADII = { xl: 'rounded-xl', full: 'rounded-full' } as const;

interface ThemeWaveToggleProps {
  size?: keyof typeof SIZES;
  rounded?: keyof typeof RADII;
}

export function ThemeWaveToggle({ size = 'md', rounded = 'xl' }: ThemeWaveToggleProps) {
  const { theme, setThemePreference } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const next = isDark ? 'light' : 'dark';
    const rect = event.currentTarget.getBoundingClientRect();
    runThemeTransition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, () => {
      // The DOM must already show the new theme when the transition takes its "after" snapshot.
      document.documentElement.classList.toggle('dark', next === 'dark');
      flushSync(() => setThemePreference(next));
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      title={label}
      className={`focus-ring flex ${SIZES[size]} ${RADII[rounded]} shrink-0 items-center justify-center border border-border bg-bg-secondary text-text-secondary transition-colors hover:text-text-primary active:scale-95`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={`h-5 w-5 transition-transform duration-700 ease-out motion-reduce:transition-none ${isDark ? 'rotate-180' : ''}`}
      >
        <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
      </svg>
    </button>
  );
}
