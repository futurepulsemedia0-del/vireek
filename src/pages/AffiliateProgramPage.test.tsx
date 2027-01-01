import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { estimateAffiliateEarnings } from '@/lib/affiliateEstimate';
import { AffiliateProgramPage } from './AffiliateProgramPage';

vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));
vi.mock('@/lib/seo', () => ({ useSEO: () => undefined }));

const renderPage = () => render(<MemoryRouter><AffiliateProgramPage /></MemoryRouter>);

describe('estimateAffiliateEarnings', () => {
  it('computes monthly and total cents', () => {
    expect(estimateAffiliateEarnings({ referrals: 10, planUsd: 200, ratePct: 15, months: 12 })).toMatchObject({ monthlyCents: 30_000, totalCents: 360_000 });
  });
  it('never exceeds the program caps', () => {
    expect(estimateAffiliateEarnings({ referrals: 1, planUsd: 100, ratePct: 90, months: 99 })).toMatchObject({ monthlyCents: 2_000, months: 12 });
  });
  it('treats invalid numbers as the minimum', () => {
    expect(estimateAffiliateEarnings({ referrals: NaN, planUsd: -5, ratePct: NaN, months: 0 })).toMatchObject({ totalCents: 0, months: 1 });
  });
});

describe('AffiliateProgramPage', () => {
  it('sends every Apply link to the real partner application', () => {
    renderPage();
    const links = screen.getAllByRole('link', { name: 'Apply now' });
    expect(links.length).toBeGreaterThan(0);
    links.forEach((a) => expect(a.getAttribute('href')).toBe('/partner-portal/apply'));
  });
  it('updates the estimate when a slider moves', () => {
    renderPage();
    fireEvent.change(screen.getByRole('slider', { name: 'Paying customers you refer' }), { target: { value: '20' } });
    expect(screen.getByTestId('estimate-total').textContent).toBe('$7,200');
  });
});
