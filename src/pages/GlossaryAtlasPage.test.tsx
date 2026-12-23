// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GlossaryAtlasPage } from './GlossaryAtlasPage';

vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));
vi.mock('@/components/marketing/DeepContent', () => ({ DeepContent: () => null }));
vi.mock('@/components/ui/BackButton', () => ({ BackButton: () => null }));
vi.mock('@/lib/seo', () => ({ useSEO: () => undefined }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const open = (url = '/glossary') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <GlossaryAtlasPage />
    </MemoryRouter>,
  );
const detail = () => screen.getByRole('region', { name: /./ }).querySelector('h2')?.textContent;

describe('GlossaryAtlasPage', () => {
  it('opens the term named in the URL', () => {
    open('/glossary#webhook');
    expect(detail()).toBe('Webhook');
  });

  it('selects a term on click', () => {
    open();
    fireEvent.click(screen.getByRole('link', { name: /^Voicemail/ }));
    expect(detail()).toBe('Voicemail');
    expect(window.location.hash).toBe('#voicemail');
  });

  it('shows an empty state and recovers from it', () => {
    open();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzzzqq' } });
    expect(screen.getByText('Nothing matches that search')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all terms' }));
    expect(screen.getByRole('link', { name: /^Voicemail/ })).toBeTruthy();
  });

  it('filters by category', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /^Security & Compliance/ }));
    expect(screen.queryByRole('link', { name: /^Voicemail/ })).toBeNull();
  });
});
