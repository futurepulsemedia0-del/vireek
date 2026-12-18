import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setLanguage = vi.fn();

vi.mock('@/i18n/accountMenuNamespace', () => ({
  useAccountMenuT: () => ({
    t: (key: string, o?: { defaultValue?: string; name?: string }) =>
      (o?.defaultValue ?? key).replace('{{name}}', o?.name ?? ''),
    language: 'en',
  }),
}));

vi.mock('@/contexts/AccessibilityContext', () => ({
  useAccessibility: () => ({ language: 'en', setLanguage }),
}));

vi.mock('@/components/ThemeSegmentedControl', () => ({
  ThemeSegmentedControl: ({ labelledBy }: { labelledBy?: string }) => (
    <div role="radiogroup" aria-labelledby={labelledBy}>
      <button type="button" role="radio" aria-checked="false" tabIndex={-1}>Light</button>
      <button type="button" role="radio" aria-checked="true" tabIndex={0}>Dark</button>
      <button type="button" role="radio" aria-checked="false" tabIndex={-1}>System</button>
    </div>
  ),
}));

vi.mock('framer-motion', () => {
  type MotionProps = HTMLAttributes<HTMLDivElement> & {
    initial?: unknown;
    animate?: unknown;
    exit?: unknown;
    transition?: unknown;
  };
  const MotionDiv = forwardRef<HTMLDivElement, MotionProps>(
    ({ children, initial: _i, animate: _a, exit: _e, transition: _t, ...rest }, ref) => (
      <div ref={ref} {...rest}>
        {children}
      </div>
    ),
  );
  MotionDiv.displayName = 'MotionDiv';
  return {
    motion: { div: MotionDiv },
    AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

import { AccountMenu, getInitial } from './AccountMenu';

const fns = {
  onNavigate: vi.fn(),
  onShortcuts: vi.fn(),
  onAccessibility: vi.fn(),
  onSignOut: vi.fn(),
};

function setup(over: Partial<Parameters<typeof AccountMenu>[0]> = {}) {
  render(
    <MemoryRouter>
      <AccountMenu email="owner@example.com" displayName="Alisina Moradi" isOwner {...fns} {...over} />
      <button type="button">outside</button>
    </MemoryRouter>,
  );
  return screen.getByTestId('account-menu-trigger');
}

const open = (trigger: HTMLElement) => fireEvent.click(trigger);
const panel = () => screen.getByTestId('account-menu-panel');

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('getInitial', () => {
  it('handles latin, Persian and emoji names', () => {
    expect(getInitial('alisina')).toBe('A');
    expect(getInitial('  علی ')).toBe('ع');
    expect(getInitial('😀 Sam')).toBe('😀');
    expect(getInitial('   ')).toBe('V');
  });
});

describe('AccountMenu', () => {
  it('opens as a labelled dialog and focuses the first item', () => {
    const trigger = setup();
    open(trigger);
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'My account' })).toHaveFocus();
  });

  it('renders the panel after the trigger so Tab order is logical', () => {
    const trigger = setup();
    open(trigger);
    expect(trigger.compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps Sign out outside the scrolling region', () => {
    open(setup());
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    const scroller = panel().querySelector('.overflow-y-auto') as HTMLElement;
    expect(scroller.contains(signOut)).toBe(false);
    expect(panel().contains(signOut)).toBe(true);
  });

  it('moves with ArrowDown/ArrowUp (wrapping), Home and End', () => {
    open(setup());
    const first = screen.getByRole('link', { name: 'My account' });
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowUp' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowUp' });
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'End' });
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
  });

  it('ArrowDown leaves the theme control instead of changing the theme', () => {
    open(setup());
    const dark = screen.getByRole('radio', { name: 'Dark' });
    dark.focus();
    fireEvent.keyDown(dark, { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: /^Language/ })).toHaveFocus();
  });

  it('typeahead jumps to the next item starting with the typed letter', () => {
    open(setup());
    fireEvent.keyDown(screen.getByRole('link', { name: 'My account' }), { key: 's' });
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveFocus();
  });

  it('Escape closes the menu and returns focus to the trigger', () => {
    const trigger = setup();
    open(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes on an outside pointer press', () => {
    open(setup());
    fireEvent.pointerDown(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('ArrowDown on the closed trigger opens the menu', () => {
    const trigger = setup();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows Billing and Team only with permission', () => {
    open(setup());
    expect(screen.queryByRole('link', { name: 'Billing & plan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Team & invites' })).not.toBeInTheDocument();
    cleanup();
    open(setup({ canViewBilling: true, canManageTeam: true }));
    expect(screen.getByRole('link', { name: 'Billing & plan' })).toHaveAttribute('href', '/dashboard/billing');
    expect(screen.getByRole('link', { name: 'Team & invites' })).toHaveAttribute('href', '/dashboard/team');
  });

  it('labels a non-owner as team member', () => {
    setup({ isOwner: false });
    expect(screen.getByText('Team member')).toBeInTheDocument();
  });

  it('language: drills in, selects, goes back and returns focus to the Language row', () => {
    open(setup());
    fireEvent.click(screen.getByRole('button', { name: /^Language/ }));
    const list = screen.getByRole('listbox', { name: 'Language' });
    expect(within(list).getByRole('option', { name: /English/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(list).getByRole('option', { name: /English/ })).toHaveFocus();
    fireEvent.click(within(list).getByRole('option', { name: /Español/ }));
    expect(setLanguage).toHaveBeenCalledWith('es');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Language/ })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Language set to Español');
  });

  it('Escape inside a sub view goes back one level without closing', () => {
    open(setup());
    fireEvent.click(screen.getByRole('button', { name: /^Help & resources/ }));
    expect(screen.getByRole('link', { name: 'Help center' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Help center' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Help & resources/ })).toHaveFocus();
  });

  it('help view: shortcuts and accessibility actions close the menu and fire once', () => {
    open(setup());
    fireEvent.click(screen.getByRole('button', { name: /^Help & resources/ }));
    fireEvent.click(screen.getByRole('button', { name: /Keyboard shortcuts/ }));
    expect(fns.onShortcuts).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    open(screen.getByTestId('account-menu-trigger'));
    fireEvent.click(screen.getByRole('button', { name: 'Accessibility' }));
    expect(fns.onAccessibility).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('navigation links close the menu and notify the drawer', () => {
    open(setup());
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(fns.onNavigate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Sign out closes the menu and calls onSignOut', () => {
    open(setup());
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(fns.onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('survives an avatar that fails to load by falling back to the initial', () => {
    const trigger = setup({ avatarUrl: 'https://example.invalid/a.png' });
    const img = trigger.querySelector('img') as HTMLImageElement;
    expect(img).toBeTruthy();
    act(() => {
      fireEvent.error(img);
    });
    expect(trigger.querySelector('img')).toBeNull();
    expect(trigger).toHaveTextContent('A');
  });
});
