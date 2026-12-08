import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RefundPolicyContent } from '@/components/sections/RefundPolicyContent';

// The public refund text must keep matching what the billing code does
// (see docs/legal/refund-cancellation.md). These tests fail if a future edit
// drops a verified fact or leaks an internal marker onto the public page.
function pageText(): string {
  const { container } = render(
    <MemoryRouter>
      <RefundPolicyContent />
    </MemoryRouter>,
  );
  return (container.textContent ?? '').replace(/\s+/g, ' ');
}

describe('RefundPolicyContent', () => {
  beforeAll(() => {
    // jsdom has no IntersectionObserver (used by the TOC and framer-motion).
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
        takeRecords() { return []; }
      },
    );
  });

  it('renders a single h1 and all ten sections', () => {
    const { container } = render(
      <MemoryRouter>
        <RefundPolicyContent />
      </MemoryRouter>,
    );
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(container.querySelectorAll('h2')).toHaveLength(10);
  });

  it('says cancellation ends at the period end and creates no refund or credit', () => {
    const text = pageText();
    expect(text).toMatch(/end of your current billing period/i);
    expect(text).toMatch(/does not by itself create a refund or a credit/i);
    expect(text).toMatch(/Only the account owner can cancel/i);
  });

  it('describes the card-required 14-day trial, not a card-free one', () => {
    const text = pageText();
    expect(text).toMatch(/14 days/);
    expect(text).toMatch(/asks for a payment card/i);
    expect(text).toMatch(/60 for the whole trial/);
    expect(text).not.toMatch(/not charged until you actively/i);
  });

  it('states that upgrades are charged immediately and downgrades wait for the next period', () => {
    const text = pageText();
    expect(text).toMatch(/invoiced and charged right away/i);
    expect(text).toMatch(/Downgrading takes effect at the start of your next billing period/i);
    expect(text).toMatch(/monthly and annual billing is not available in the dashboard/i);
  });

  it('never shows internal TODO markers to the public', () => {
    expect(pageText()).not.toMatch(/TODO\(|\[COUNSEL\]|\[VERIFY\]/);
  });

  it('links to the terms and the SLA', () => {
    const { container } = render(
      <MemoryRouter>
        <RefundPolicyContent />
      </MemoryRouter>,
    );
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/terms');
    expect(hrefs).toContain('/sla');
  });
});
