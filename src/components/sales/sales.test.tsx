import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomerPreview } from './CustomerPreview';
import { FollowUpDraft } from './FollowUpDraft';
import { SalesLossPanel } from './SalesLossPanel';
import type { Lead } from '@/lib/supabase';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
afterEach(cleanup);

const lead = (over: Partial<Lead> & Record<string, unknown>) =>
  ({ id: '1', name: 'Sam Lee', email: null, service_interested: null, stage: 'won', ...over }) as Lead;

describe('sales components', () => {
  it('shows the subtotal for every line', () => {
    render(<CustomerPreview customer="Sam" lines={[{ id: 'a', description: 'Repair', quantity: 2, unit_price_cents: 1250 }]} />);
    expect(screen.getAllByText('$25').length).toBe(2);
  });

  it('does not offer a draft without an email', () => {
    render(<FollowUpDraft lead={lead({})} />);
    expect(screen.getByText('No email on file')).toBeTruthy();
  });

  it('puts the edited message into the mail link', () => {
    render(<FollowUpDraft lead={lead({ email: 'sam@example.com' })} />);
    fireEvent.change(screen.getByRole('textbox', { hidden: true }), { target: { value: 'Hello & bye' } });
    const href = screen.getByRole('link', { hidden: true }).getAttribute('href')!;
    expect(href.startsWith('mailto:sam@example.com?')).toBe(true);
    expect(href).toContain('body=Hello%20%26%20bye');
  });

  it('takes the median of days to close for won quotes', () => {
    const won = (id: string, day: number) =>
      lead({ id, quote_sent_at: '2026-01-01T00:00:00Z', stage_updated_at: `2026-01-0${day}T00:00:00Z` });
    render(<SalesLossPanel leads={[won('1', 2), won('2', 4), won('3', 8)]} userId="u" onSaved={async () => {}} />);
    expect(screen.getByText('3')).toBeTruthy();
  });
});
