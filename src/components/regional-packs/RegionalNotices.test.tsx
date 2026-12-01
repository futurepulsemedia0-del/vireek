import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (_k: string, d?: string) => d ?? _k }) }));

import { RegionalNotices } from './RegionalNotices';

const mount = (region?: { country?: string; subdivision?: string }) => render(<MemoryRouter><RegionalNotices region={region} /></MemoryRouter>);
const href = (name: RegExp) => screen.getByRole('link', { name }).getAttribute('href');

afterEach(() => {
  cleanup();
  delete (navigator as unknown as { languages?: unknown }).languages;
});

describe('RegionalNotices', () => {
  it('Germany: links the AI disclosure, cookie, call-recording and Impressum pages', () => {
    mount({ country: 'DE' });
    expect(href(/AI call disclosure/)).toBe('/ai-disclosure');
    expect(href(/Cookies and similar/)).toBe('/cookies');
    expect(href(/Call recording/)).toBe('/call-recording-consent');
    expect(href(/Impressum/)).toBe('/impressum');
    expect(screen.getByText(/Marketing messages/)).toBeInTheDocument(); // inline notice: text, not a link
    expect(screen.queryByRole('link', { name: /Marketing messages/ })).toBeNull();
  });

  it('United States (Texas): no Impressum entry', () => {
    mount({ country: 'US', subdivision: 'TX' });
    expect(screen.queryByRole('link', { name: /Impressum/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Cookies and similar/ })).toBeInTheDocument();
  });

  it('unknown region: says so and lists every notice, Impressum included', () => {
    mount({});
    expect(screen.getByText(/could not tell where you are/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Impressum/ })).toBeInTheDocument();
  });

  it('shows the draft note while the pack has no counsel sign-off', () => {
    mount({ country: 'GB' });
    expect(screen.getByRole('note')).toHaveTextContent(/draft/i);
  });

  it('without an explicit region it uses the browser language hint after mount', async () => {
    Object.defineProperty(navigator, 'languages', { value: ['de-AT'], configurable: true });
    mount(undefined);
    expect(await screen.findByText(/Based on your browser language/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Impressum/ })).toBeInTheDocument(); // AT: proposed
  });

  it('has an accessible name on its section', () => {
    mount({ country: 'AU' });
    expect(screen.getByRole('region', { name: /Notices for your region/ })).toBeInTheDocument();
  });
});
