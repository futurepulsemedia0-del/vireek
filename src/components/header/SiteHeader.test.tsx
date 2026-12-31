import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { reactI18nextMock } from '@/test/i18nMock';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { SiteHeader } from '@/components/header/SiteHeader';

vi.mock('react-i18next', () => reactI18nextMock);

const renderHeader = () =>
  render(
    <ThemeProvider>
      <MemoryRouter>
        <SiteHeader />
      </MemoryRouter>
    </ThemeProvider>,
  );

/* The header picks its layout from matchMedia, so each test states which screen it is on. */
const setViewport = (desktop: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: desktop, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
};

describe('SiteHeader', () => {
  const original = window.matchMedia;
  beforeEach(() => setViewport(true));
  afterEach(() => {
    window.matchMedia = original;
  });

  it('links search, log in and sign-up to real routes', () => {
    renderHeader();
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('link', { name: 'nav.search' })).toHaveAttribute('href', '/search');
    expect(header.getByRole('link', { name: 'cta.login' })).toHaveAttribute('href', '/login');
    expect(header.getByRole('link', { name: /cta\.startFreeTrial/ })).toHaveAttribute('href', '/signup');
  });

  it('keeps the phone button and the old try menu out of the bar', () => {
    renderHeader();
    const header = within(screen.getByRole('banner'));
    expect(header.queryByRole('link', { name: 'cta.talkToSarah' })).not.toBeInTheDocument();
    expect(header.queryByRole('button', { name: 'tryMenu.button' })).not.toBeInTheDocument();
  });

  it('shows the Try pill instead of the desktop actions on small screens', () => {
    setViewport(false);
    renderHeader();
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('button', { name: 'tryMenu.button' })).toBeInTheDocument();
    expect(header.getByRole('link', { name: 'nav.search' })).toHaveAttribute('href', '/search');
    expect(header.queryByRole('link', { name: /cta\.startFreeTrial/ })).not.toBeInTheDocument();
  });

  it('opens the drawer from the menu button and closes it with Escape', () => {
    renderHeader();
    const burger = within(screen.getByRole('banner')).getByRole('button', { name: 'menu.open' });
    fireEvent.click(burger);
    const dialog = screen.getByRole('dialog', { name: 'Site menu' });
    expect(burger).toHaveAttribute('aria-expanded', 'true');
    expect(within(dialog).getByRole('link', { name: 'cta.talkToSarah' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(burger).toHaveAttribute('aria-expanded', 'false');
  });
});
