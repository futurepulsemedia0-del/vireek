import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import en from '@/locales/consent/en.json';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/lib/consent/sync', () => ({ startConsentSync: () => () => undefined, linkConsentToAccount: async () => undefined }));
vi.mock('@/components/consent/PreferenceCenter', () => ({ default: () => <div role="dialog" aria-label="Cookie settings" /> }));
vi.mock('@/i18n/consentNamespace', () => ({
  useConsentT: () => ({
    language: 'en',
    t: (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], en) as string,
  }),
}));

import { ConsentBanner } from '@/components/consent/ConsentBanner';
import { ConsentManager } from '@/components/consent/ConsentManager';
import { __resetConsentForTests } from '@/lib/consent/engine';

const noop = () => undefined;
const setLanguages = (langs: string[]) => Object.defineProperty(navigator, 'languages', { value: langs, configurable: true });
const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const banner = () => screen.getByRole('region', { name: /cookie choices/i });

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); __resetConsentForTests(); });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (navigator as unknown as { languages?: unknown }).languages;
});

describe('ConsentBanner extra links', () => {
  const render0 = (extraLinks?: ReadonlyArray<{ path: string; label: string }>) =>
    render(<MemoryRouter><ConsentBanner leaving={false} onAcceptAll={noop} onReject={noop} onCustomize={noop} onDismiss={noop} extraLinks={extraLinks} /></MemoryRouter>);

  it('without extra links the legal row is unchanged: privacy and cookies only', () => {
    render0();
    const links = within(screen.getByRole('region')).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/privacy', '/cookies']);
  });

  it('renders each extra link after the standard two', () => {
    render0([{ path: '/impressum', label: 'Impressum' }]);
    const links = within(screen.getByRole('region')).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/privacy', '/cookies', '/impressum']);
  });
});

describe('ConsentManager: region-aware Impressum link', () => {
  const mount = () => render(<MemoryRouter><ConsentManager /></MemoryRouter>);

  it('German browser language: the banner links the Impressum', async () => {
    setLanguages(['de-DE']);
    mount();
    await advance(3200);
    expect(within(banner()).getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/impressum');
  });

  it('US English: banner links are unchanged', async () => {
    setLanguages(['en-US']);
    mount();
    await advance(3200);
    expect(within(banner()).queryByRole('link', { name: 'Impressum' })).toBeNull();
    expect(within(banner()).getAllByRole('link')).toHaveLength(2);
  });

  it('bare language tag gives no hint, so no extra link (the footer still carries the Impressum)', async () => {
    setLanguages(['de']);
    mount();
    await advance(3200);
    expect(within(banner()).queryByRole('link', { name: 'Impressum' })).toBeNull();
  });
});
