import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/lib/feedback/api', () => ({ logHelpSearchMiss: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/contexts/AccessibilityContext', () => ({ useAccessibility: () => ({ language: 'en' }) }));
vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));

import { HelpCenterPage } from '@/pages/HelpCenterPage';

const show = (path = '/help') => render(<MemoryRouter initialEntries={[path]}><HelpCenterPage /></MemoryRouter>);
const box = () => screen.getByRole('textbox', { name: /search the help center/i });

beforeEach(() => localStorage.clear());

describe('HelpCenterPage search', () => {
  it('restores the search from ?q=', () => {
    show('/help?q=billing');
    expect(box()).toHaveValue('billing');
    expect(screen.getByRole('list', { name: 'Search results' })).toBeInTheDocument();
  });

  it('moves between the box and results with arrow keys', () => {
    show('/help?q=billing');
    const links = within(screen.getByRole('list', { name: 'Search results' })).getAllByRole('link');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(links[0]).toHaveFocus();
    fireEvent.keyDown(links[0], { key: 'ArrowUp' });
    expect(box()).toHaveFocus();
  });

  it('every suggested search returns at least one article', () => {
    show();
    for (const topic of ['call forwarding', 'billing', 'invite', 'notifications', 'calendar', 'security']) {
      fireEvent.change(box(), { target: { value: topic } });
      expect(screen.getByRole('list', { name: 'Search results' })).toBeInTheDocument();
    }
  });

  it('saves a search on Enter and can clear the history', () => {
    show();
    fireEvent.change(box(), { target: { value: 'billing' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
    expect(screen.getByText('Try searching')).toBeInTheDocument();
  });
});
