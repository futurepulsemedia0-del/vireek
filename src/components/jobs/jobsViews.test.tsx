import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Job } from '@/lib/supabase';
import { isSnoozed } from '@/lib/notificationSnooze';
import { JobsLedger } from './JobsLedger';
import { JobsReport } from './JobsReport';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' } }) }));
afterEach(cleanup);

const job = {
  id: '1', customer_name: 'Test Customer', service_type: 'Repair', job_status: 'scheduled',
  scheduled_datetime: null, assigned_technician_id: null, invoice_amount: 120,
  invoice_currency: 'USD', invoice_status: 'sent', customer_phone: null, address: null,
} as unknown as Job;

describe('billing visibility', () => {
  it('hides amounts in the ledger without billing access', () => {
    render(<JobsLedger jobs={[job]} technicians={[]} onOpen={() => {}} canSeeBilling={false} />);
    expect(screen.queryByText('$120.00')).toBeNull();
    expect(screen.queryByText(/Unpaid/)).toBeNull();
  });

  it('hides amounts in the report without billing access', () => {
    render(<JobsReport jobs={[job]} technicians={[]} canSeeBilling={false} />);
    fireEvent.click(screen.getByText('All time'));
    expect(screen.queryByText(/Invoice amounts/)).toBeNull();
  });
});

describe('ledger keyboard', () => {
  it('opens the focused job with Enter', () => {
    const onOpen = vi.fn();
    render(<JobsLedger jobs={[job]} technicians={[]} onOpen={onOpen} canSeeBilling />);
    fireEvent.keyDown(screen.getByText('Test Customer').closest('tr')!, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledWith(job);
  });
});

describe('isSnoozed', () => {
  const later = new Date(Date.now() + 60_000).toISOString();
  const earlier = new Date(Date.now() - 60_000).toISOString();

  it('hides only future snoozes and never emergencies', () => {
    expect(isSnoozed({ type: 'system', snoozed_until: later })).toBe(true);
    expect(isSnoozed({ type: 'system', snoozed_until: earlier })).toBe(false);
    expect(isSnoozed({ type: 'emergency_call', snoozed_until: later })).toBe(false);
  });
});
