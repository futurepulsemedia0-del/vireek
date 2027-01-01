import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Every query fails, to prove that a failed read is never shown as an empty or healthy result.
vi.mock('@/lib/supabase', () => {
  const failed = Promise.resolve({ data: null, count: null, error: new Error('offline') });
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'gte', 'in', 'order', 'single']) chain[m] = () => chain;
  chain.then = failed.then.bind(failed);
  return { supabase: { from: () => chain } };
});

import { ComplianceOverview, loadComplianceRows } from './ComplianceOverview';
import { OnCallTonight } from './OnCallTonight';
import { OutboundOverview } from './OutboundOverview';

afterEach(cleanup);

describe('phone tab overviews', () => {
  it('marks every unreadable compliance row instead of guessing', async () => {
    const rows = await loadComplianceRows('owner');
    expect(rows.map((r) => r.status)).toEqual(['unreadable', 'unreadable', 'unreadable', 'unreadable']);
  });

  it('renders the unreadable rows', async () => {
    render(<MemoryRouter><ComplianceOverview ownerId="owner" /></MemoryRouter>);
    expect(await screen.findAllByText(/Could not read/)).toHaveLength(4);
  });

  it('shows no outbound totals when a campaign has no stats', () => {
    const { container } = render(<OutboundOverview campaigns={[{ id: 'c1' }]} stats={{}} />);
    expect(container.innerHTML).toBe('');
  });

  it('says when nobody is on call', () => {
    render(<OnCallTonight name={null} steps={[]} />);
    expect(screen.getByText('No one is on call')).toBeTruthy();
    expect(screen.getByText('No escalation steps yet.')).toBeTruthy();
  });
});
