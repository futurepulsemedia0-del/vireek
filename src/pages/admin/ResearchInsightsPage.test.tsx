import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ResearchInsightsPage } from '@/pages/admin/ResearchInsightsPage';
import { toConsent, toInsight, toRecruitable } from '@/lib/researchInsights';

vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/lib/seo', () => ({ useSEO: () => undefined }));

const toast = vi.fn();
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

const api = vi.hoisted(() => ({
  listInsights: vi.fn(), createInsight: vi.fn(), updateInsight: vi.fn(), deleteInsight: vi.fn(),
  listConsents: vi.fn(), createConsent: vi.fn(), updateConsent: vi.fn(), deleteConsent: vi.fn(), listRecruitable: vi.fn(),
}));
vi.mock('@/lib/researchInsightsApi', () => api);

const searchTenants = vi.hoisted(() => vi.fn());
vi.mock('@/lib/featureFlagsApi', () => ({ searchTenants }));

const raw = (over: Record<string, unknown> = {}) => ({
  id: 'i1', kind: 'finding', title: 'Status button missed with gloves', summary: 'Two of five tapped the wrong control.', evidence: null, quote: null,
  participant_ref: null, participant_consent_recorded: false, source_type: 'usability_session', source_ref: 'S03', evidence_type: 'observed',
  observed_in: 2, of_sessions: 5, severity: 'S1', confidence: 'medium', hypothesis_outcome: null, tags: ['gloves'], feature_areas: ['technician_app'],
  status: 'new', decision: null, decision_reason: null, created_at: '2029-03-01T10:00:00Z', updated_at: '2029-03-01T10:00:00Z', ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  api.listInsights.mockResolvedValue([
    toInsight(raw()),
    toInsight(raw({ id: 'i2', kind: 'hypothesis', title: 'Dispatchers prefer lists', source_ref: null, severity: null, tags: ['dispatch_board'], feature_areas: ['dispatch'], hypothesis_outcome: 'untested', status: 'triaged' })),
  ]);
  api.listConsents.mockResolvedValue([
    toConsent({ id: 'c1', tenant_id: '22222222-2222-4222-8222-222222222222', status: 'granted', scope: ['interview'], evidence: 'ticket 5', company_name: 'Acme HVAC', email: 'acme@example.com', last_contacted_on: null }),
  ]);
  api.listRecruitable.mockResolvedValue([toRecruitable({ tenant_id: '22222222-2222-4222-8222-222222222222', company_name: 'Acme HVAC', email: 'acme@example.com', scope: ['interview'] })]);
  api.createInsight.mockResolvedValue(undefined);
  searchTenants.mockResolvedValue([]);
});
afterEach(() => cleanup());

describe('ResearchInsightsPage: insights', () => {
  it('lists insights with severity, source and a summary', async () => {
    render(<ResearchInsightsPage />);
    expect(await screen.findByText('Status button missed with gloves')).toBeTruthy();
    expect(screen.getByText('Dispatchers prefer lists')).toBeTruthy();
    expect(screen.getByText('S1 Major')).toBeTruthy();
    expect(screen.getByText(/Seen in 2 of 5 sessions/)).toBeTruthy();
    expect(screen.getByText('2 of 2 insights')).toBeTruthy();
  });

  it('narrows the list when a tag chip is clicked', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    fireEvent.click(screen.getByRole('button', { name: 'Filter by tag gloves' }));
    expect(screen.queryByText('Dispatchers prefer lists')).toBeNull();
    expect(screen.getByText('1 of 2 insights match')).toBeTruthy();
  });

  it('searches the text', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'dispatchers' } });
    expect(screen.queryByText('Status button missed with gloves')).toBeNull();
  });

  it('refuses a quote without recorded consent and never calls the API', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    fireEvent.click(screen.getByRole('button', { name: /New insight/ }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Owners skip setup' } });
    fireEvent.change(screen.getByLabelText(/^What we learned/), { target: { value: 'Seen in the funnel.' } });
    fireEvent.change(screen.getByLabelText('Verbatim quote'), { target: { value: 'I never read it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record insight' }));
    expect(await screen.findByText(/needs the participant’s recorded consent/)).toBeTruthy();
    expect(api.createInsight).not.toHaveBeenCalled();
  });

  it('refuses a finding with no source and an email address in the text', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    fireEvent.click(screen.getByRole('button', { name: /New insight/ }));
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'finding' } });
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Call jo@example.com' } });
    fireEvent.change(screen.getByLabelText(/^What we learned/), { target: { value: 'Something.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record insight' }));
    expect(await screen.findByText(/Remove the email address/)).toBeTruthy();
    expect(screen.getByText(/must name where it came from/)).toBeTruthy();
    expect(api.createInsight).not.toHaveBeenCalled();
  });

  it('records a valid hypothesis with normalised tags', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    fireEvent.click(screen.getByRole('button', { name: /New insight/ }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Owners skip setup' } });
    fireEvent.change(screen.getByLabelText(/^What we learned/), { target: { value: 'Seen in the funnel.' } });
    fireEvent.change(screen.getByLabelText('Tags'), { target: { value: 'Onboarding, Tap target' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record insight' }));
    await waitFor(() => expect(api.createInsight).toHaveBeenCalledTimes(1));
    expect(api.createInsight.mock.calls[0]![0]).toMatchObject({ kind: 'hypothesis', tags: ['onboarding', 'tap_target'], hypothesis_outcome: 'untested' });
  });

  it('warns about a long number in the text without blocking', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    fireEvent.click(screen.getByRole('button', { name: /New insight/ }));
    fireEvent.change(screen.getByLabelText(/^What we learned/), { target: { value: 'Called +49 911 1234567 to follow up' } });
    expect(await screen.findByText(/may be a phone number/)).toBeTruthy();
  });
});

describe('ResearchInsightsPage: tabs and recruiting', () => {
  it('switches to recruiting consent and shows who may be invited', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    fireEvent.click(screen.getByRole('tab', { name: 'Recruiting consent' }));
    expect(await screen.findByText('Who to invite next')).toBeTruthy();
    expect((await screen.findAllByText('Acme HVAC')).length).toBeGreaterThan(0);
    expect(api.listRecruitable).toHaveBeenCalledWith('interview');
  });

  it('moves between tabs with the arrow keys', async () => {
    render(<ResearchInsightsPage />);
    await screen.findByText('Status button missed with gloves');
    const first = screen.getByRole('tab', { name: 'Insights' });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Recruiting consent' }).getAttribute('aria-selected')).toBe('true');
  });

  it('will not save a granted consent without a scope and a pointer to the evidence', async () => {
    render(<ResearchInsightsPage />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Recruiting consent' }));
    fireEvent.click(await screen.findByRole('button', { name: /Record consent/ }));
    fireEvent.change(screen.getAllByLabelText('Status')[0]!, { target: { value: 'granted' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save consent' }));
    expect(await screen.findByText(/Choose what the account agreed to/)).toBeTruthy();
    expect(api.createConsent).not.toHaveBeenCalled();
  });
});
