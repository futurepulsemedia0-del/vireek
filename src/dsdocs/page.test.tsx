import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import { DesignSystemDocsPage } from '@/pages/DesignSystemDocsPage';
import { SECTIONS, TITLES } from './content';

vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('@/components/LanguageSwitcher', () => ({ LanguageSwitcher: () => null }));

const open = (section: string) => render(<MemoryRouter initialEntries={[`/dashboard/design-system?section=${section}`]}><DesignSystemDocsPage /></MemoryRouter>);
afterEach(cleanup);

describe('DesignSystemDocsPage', () => {
  it.each(SECTIONS)('renders the %s section', (id) => {
    open(id);
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe(TITLES[id][0]);
  });

  it('falls back to the overview for an unknown section', () => {
    open('nope');
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Overview');
  });

  it.each(SECTIONS)('translates every column header in %s', async (id) => {
    await i18n.changeLanguage('fa');
    open(id);
    const latinOnly = screen.queryAllByRole('columnheader').map((h) => h.textContent ?? '').filter((text) => !/[\u0600-\u06FF]/.test(text) && !['rem', 'Story'].includes(text));
    expect(latinOnly).toEqual([]);
    await i18n.changeLanguage('en');
  });

  it('switches its copy to Persian, right to left', async () => {
    await i18n.changeLanguage('fa');
    open('states');
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('وضعیت‌ها');
    expect(document.querySelector('[dir="rtl"]')).not.toBeNull();
    await i18n.changeLanguage('en');
  });
});
