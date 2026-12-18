import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeWaveToggle } from './ThemeWaveToggle';

// Vitest globals are off in this project, so RTL's auto-cleanup isn't registered.
afterEach(() => {
  cleanup();
  document.documentElement.classList.remove('dark');
});

const mocks = vi.hoisted(() => ({ useTheme: vi.fn(), setThemePreference: vi.fn() }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: mocks.useTheme }));
vi.mock('@/lib/themeTransition', () => ({
  runThemeTransition: (_origin: unknown, apply: () => void) => apply(),
}));

function setTheme(theme: 'light' | 'dark') {
  mocks.useTheme.mockReturnValue({ theme, setThemePreference: mocks.setThemePreference });
}

describe('ThemeWaveToggle', () => {
  it('labels the button with the theme it will switch to', () => {
    setTheme('dark');
    render(<ThemeWaveToggle />);
    expect(screen.getByLabelText('Switch to light theme')).toBeTruthy();
  });

  it('switches light to dark and updates the root class', () => {
    setTheme('light');
    render(<ThemeWaveToggle />);
    fireEvent.click(screen.getByLabelText('Switch to dark theme'));
    expect(mocks.setThemePreference).toHaveBeenCalledWith('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('switches dark to light', () => {
    setTheme('dark');
    document.documentElement.classList.add('dark');
    render(<ThemeWaveToggle />);
    fireEvent.click(screen.getByLabelText('Switch to light theme'));
    expect(mocks.setThemePreference).toHaveBeenCalledWith('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
