import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CreditCard, PhoneCall } from 'lucide-react';
import { QuietRail, type QuietRailProps } from './QuietRail';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: { defaultValue?: string; name?: string }) => (o?.defaultValue ?? k).replace('{{name}}', o?.name ?? '') }),
}));
vi.mock('@/lib/locationStore', () => ({ useLocations: () => ({ status: 'ready', locations: [], activeLocation: null, setActive: vi.fn(), reload: vi.fn() }) }));
vi.mock('@/components/GlobalSearchPalette', () => ({ openPalette: vi.fn() }));

const page = (href: string, name: string) => ({ href, name, active: false });
const base: QuietRailProps = {
  collapsed: false,
  overview: page('/dashboard', 'Overview'),
  pinned: [],
  areas: [
    { id: 'calls', title: 'Calls', icon: PhoneCall, home: '/dashboard/calls', current: false, count: 3, pages: [page('/dashboard/calls', 'Call History')] },
    { id: 'money', title: 'Money', icon: CreditCard, home: '/dashboard/billing', current: false, pages: [page('/dashboard/billing', 'Billing')] },
  ],
  workspaceName: 'Acme',
  canManageLocations: true,
  liveCallSince: null,
  isPinned: () => false,
  onTogglePin: vi.fn(),
  onNavigate: vi.fn(),
  onShortcuts: vi.fn(),
  onToggleCollapsed: vi.fn(),
  askData: { label: 'Ask your data', icon: PhoneCall, open: vi.fn() },
  notifications: null,
  account: null,
};
const show = (props: Partial<QuietRailProps> = {}) => render(<MemoryRouter><QuietRail {...base} {...props} /></MemoryRouter>);

describe('QuietRail', () => {
  it('keeps Settings inside the scrolling menu, not in the fixed footer', () => {
    show({ areas: [{ id: 'settings', title: 'Settings', icon: PhoneCall, home: '/dashboard/settings', current: false, pages: [] }] });
    expect(screen.getByRole('button', { name: /Settings/ }).closest('nav')).not.toBeNull();
  });

  it('shows no invented data for a new account', () => {
    show({ areas: [] });
    expect(screen.queryByText('Pinned')).toBeNull();
    expect(screen.queryByText('Live call')).toBeNull();
  });

  it('opens and closes an area, hiding its count while open', () => {
    show();
    const calls = screen.getByRole('button', { name: /Calls/ });
    expect(calls.textContent).toContain('3');
    fireEvent.click(calls);
    expect(screen.getByRole('link', { name: 'Call History' })).toBeTruthy();
    expect(calls.textContent).not.toContain('3');
    fireEvent.click(calls);
    expect(screen.queryByRole('link', { name: 'Call History' })).toBeNull();
  });

  it('uses a flyout when collapsed and closes it with Escape', () => {
    show({ collapsed: true });
    const calls = screen.getByRole('button', { name: 'Calls' });
    fireEvent.click(calls);
    expect(screen.getByRole('dialog', { name: 'Calls' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(calls);
  });

  it('pins a page', () => {
    const onTogglePin = vi.fn();
    show({ onTogglePin });
    fireEvent.click(screen.getByRole('button', { name: /Money/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Pin Billing to shortcuts' }));
    expect(onTogglePin).toHaveBeenCalledWith('/dashboard/billing');
  });
});

describe('QuietRail keyboard and flyout', () => {
  it('keeps one tab stop in the list and moves with the arrows', () => {
    const { container } = show();
    const rows = [...container.querySelectorAll<HTMLElement>('nav .qr-item')];
    expect(rows.filter((el) => el.tabIndex === 0)).toHaveLength(1);
    rows[0]!.focus();
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: 'ArrowRight' });
    expect(screen.getByRole('link', { name: 'Call History' })).toBeTruthy();
  });

  it('puts pages after the third under More', () => {
    const pages = ['a', 'b', 'c', 'd'].map((n) => page(`/dashboard/${n}`, n));
    show({ collapsed: true, areas: [{ ...base.areas[0]!, pages }] });
    fireEvent.click(screen.getByRole('button', { name: 'Calls' }));
    expect(screen.getByRole('heading', { name: 'More' })).toBeTruthy();
  });
});
