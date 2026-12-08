// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ComponentHistorySection, IncidentHistorySection } from './PublicStatusSections';
import { parsePostmortems, parsePublicSummary, parseIncident } from '@/lib/publicStatus';

afterEach(cleanup);

const ID = '3f0a6a52-6c0e-4c53-9a4d-0b8f0c6c1d11';
const summaryRaw = (uptime: number | null, voice: number | null = null) => ({
  generated_at: '2026-12-06T09:00:00Z', status: 'operational',
  components: [{ id: 'voice-ai', name: 'Sarah — AI Voice Receptionist', description: 'x', status: 'operational', uptime_percent: uptime,
    history: [{ date: '2026-12-03', status: 'no_data', outage_minutes: null }, { date: '2026-12-04', status: 'operational', outage_minutes: 0 },
              { date: '2026-12-05', status: 'outage', outage_minutes: 45 }] }],
  active_incidents: [], scheduled_maintenance: [], synthetic_probes: { voice_availability_30d: voice, samples_30d: 120 },
});
const incident = (over: Record<string, unknown> = {}) => parseIncident({
  id: ID, title: 'Call answering delayed', impact: 'major', status: 'resolved', component_id: 'voice-ai', summary: 'Calls rang longer than usual.',
  started_at: '2026-12-05T10:00:00Z', resolved_at: '2026-12-05T10:45:00Z', updates: [{ status: 'resolved', message: 'All calls are answered normally.', at: '2026-12-05T10:45:00Z' }], ...over,
})!;

describe('ComponentHistorySection', () => {
  it('shows "not measured yet" and no percentage when the API computed none', () => {
    const { container } = render(<ComponentHistorySection summary={parsePublicSummary(summaryRaw(null))!} />);
    expect(screen.getByText('Uptime not measured yet')).toBeTruthy();
    expect(container.textContent).not.toMatch(/\d%/);
  });
  it('shows the computed uptime and separates measured test calls', () => {
    render(<ComponentHistorySection summary={parsePublicSummary(summaryRaw(99.9, 99.2))!} />);
    expect(screen.getByText('99.9% uptime')).toBeTruthy();
    expect(screen.getByText(/99.2% of the time over the last 30 days \(120 calls\)/)).toBeTruthy();
  });
  it('draws untracked days grey and exposes the counts to screen readers', () => {
    render(<ComponentHistorySection summary={parsePublicSummary(summaryRaw(null))!} />);
    const bar = screen.getByRole('img');
    expect(bar.getAttribute('aria-label')).toContain('1 operational, 0 degraded and 1 outage days, 1 days not tracked');
    const days = bar.querySelectorAll('span');
    expect(days).toHaveLength(3);
    expect(days[0].className).toContain('bg-border');
    expect(days[0].getAttribute('title')).toBe('2026-12-03: Not tracked yet');
    expect(days[2].getAttribute('title')).toBe('2026-12-05: Outage (about 45 min)');
  });
});

describe('IncidentHistorySection', () => {
  const summary = parsePublicSummary(summaryRaw(null))!;
  const pm = parsePostmortems([{ incident_id: ID, summary: 'A routing change slowed answering.', root_cause: 'No staged rollout.', customer_impact: 'Longer waits.', follow_ups: '', published_at: '2026-12-06T08:00:00Z' }]);

  it('shows the staff-written post-incident summary for a resolved incident', () => {
    render(<IncidentHistorySection summary={summary} incidents={[incident()]} postmortems={pm} />);
    expect(screen.getByText('Post-incident summary')).toBeTruthy();
    expect(screen.getByText('No staged rollout.')).toBeTruthy();
    expect(screen.queryByText('What we are changing')).toBeNull(); // empty fields are not rendered
    expect(screen.getByText('Lasted 45 min')).toBeTruthy();
    expect(screen.getByText('Sarah — AI Voice Receptionist')).toBeTruthy();
  });
  it('says plainly when no summary is published, and never shows one for an open incident', () => {
    const { rerender } = render(<IncidentHistorySection summary={summary} incidents={[incident()]} postmortems={[]} />);
    expect(screen.getByText(/has not been published for this incident/)).toBeTruthy();
    rerender(<IncidentHistorySection summary={summary} incidents={[incident({ status: 'monitoring', resolved_at: null })]} postmortems={pm} />);
    expect(screen.queryByText('Post-incident summary')).toBeNull();
    expect(screen.queryByText(/has not been published/)).toBeNull();
  });
  it('renders the update timeline and an honest empty state', () => {
    const { rerender } = render(<IncidentHistorySection summary={summary} incidents={[incident()]} postmortems={[]} />);
    expect(within(screen.getByRole('list')).getByText('All calls are answered normally.')).toBeTruthy();
    rerender(<IncidentHistorySection summary={summary} incidents={[]} postmortems={[]} />);
    expect(screen.getByText('No incidents reported in the last 90 days.')).toBeTruthy();
  });
});
