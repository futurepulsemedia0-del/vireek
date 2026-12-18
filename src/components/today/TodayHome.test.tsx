import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TodayHome } from './TodayHome';

// Vitest globals are off in this project, so RTL's auto-cleanup isn't registered.
afterEach(cleanup);

const mocks = vi.hoisted(() => ({ useToday: vi.fn(), refresh: vi.fn() }));
vi.mock('./useToday', () => ({ useToday: mocks.useToday }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'owner-1', invoice_currency: 'USD' }, isOwner: true, teamMember: null }),
}));
vi.mock('@/components/sarah/SarahKnowledgeCard', () => ({ SarahKnowledgeCard: () => null }));
vi.mock('@/components/sarah/SarahOrb', () => ({ SarahOrb: () => null }));
vi.mock('@/components/LiveIndicator', () => ({ LiveIndicator: () => null }));
vi.mock('./RecoveredHero', () => ({ RecoveredHero: () => <div data-testid="hero" /> }));

const baseData = (over: Record<string, unknown> = {}) => ({
  window: { date: '2026-12-18', timezone: 'Europe/Berlin' },
  currency: 'USD',
  hero: {},
  tiles: { callsHandled: 7, emergencies: 2, jobsBooked: 3, practiceExcluded: 0 },
  attention: { items: [], total: 0 },
  truncated: false,
  liveUnavailable: false,
  empty: null,
  loadedAt: Date.now(),
  ...over,
});

function setToday(over: Record<string, unknown> = {}) {
  mocks.useToday.mockReturnValue({
    data: baseData(),
    status: 'ready',
    stale: false,
    lastOkAt: Date.now(),
    realtime: 'connected',
    refresh: mocks.refresh,
    ...over,
  });
}

function renderToday() {
  return render(
    <MemoryRouter>
      <TodayHome />
    </MemoryRouter>,
  );
}

describe('TodayHome', () => {
  it('shows the three tiles with their numbers', () => {
    setToday();
    renderToday();
    expect(screen.getByText('Calls handled')).toBeTruthy();
    expect(screen.getByText('Emergencies')).toBeTruthy();
    expect(screen.getByText('Jobs booked')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByTestId('hero')).toBeTruthy();
  });

  it('says nothing needs attention when the list is empty', () => {
    setToday();
    renderToday();
    expect(screen.getByText('Nothing needs you right now.')).toBeTruthy();
  });

  it('lists attention items with their severity label', () => {
    setToday({
      data: baseData({
        attention: {
          total: 1,
          items: [{ key: 'k1', kind: 'emergency', severity: 'critical', title: 'Burst pipe call', detail: 'Caller waiting', at: new Date().toISOString(), href: '/dashboard/calls' }],
        },
      }),
    });
    renderToday();
    expect(screen.getByText('Burst pipe call')).toBeTruthy();
    expect(screen.getByText('Urgent')).toBeTruthy();
  });

  it('shows the empty card instead of tiles for an account with no calls yet', () => {
    setToday({ data: baseData({ empty: 'no_calls_yet' }) });
    renderToday();
    expect(screen.getByText('Try a test call')).toBeTruthy();
    expect(screen.queryByText('Calls handled')).toBeNull();
  });

  it('keeps the numbers on screen and shows a banner when a refresh failed', () => {
    setToday({ stale: true });
    renderToday();
    expect(screen.getByTestId('today-stale')).toBeTruthy();
    expect(screen.getByText('Calls handled')).toBeTruthy();
  });

  it('warns when a busy day was truncated', () => {
    setToday({ data: baseData({ truncated: true }) });
    renderToday();
    expect(screen.getByText(/Real totals may be higher/)).toBeTruthy();
  });
});
