import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { loadBrief, loadToday } from '@/lib/offline/fieldApi';
import { TechnicianFieldPage } from './TechnicianFieldPage';

vi.mock('@/lib/offline/fieldApi', () => ({ loadToday: vi.fn().mockResolvedValue([]), loadBrief: vi.fn(), advanceStatusLocal: vi.fn() }));
vi.mock('@/components/jobs/ComplianceStartGuard', () => ({ useComplianceStartGuard: () => ({ guardStart: vi.fn(), complianceDialog: null }) }));

describe('TechnicianFieldPage', () => {
  it('shows the empty state when there are no jobs', async () => {
    render(<MemoryRouter><TechnicianFieldPage /></MemoryRouter>);
    expect(await screen.findByText('No jobs scheduled today.')).toBeTruthy();
  });

  it('records arrival on the device before offering to start work', async () => {
    vi.mocked(loadToday).mockResolvedValue([{ id: 'j1', job_status: 'en_route', customer_name: 'Test', service_type: 'Repair', address: null, scheduled_datetime: null, safety_flag: false } as never]);
    vi.mocked(loadBrief).mockResolvedValue({ error: 'not_found' } as never);
    render(<MemoryRouter><TechnicianFieldPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("I've arrived"));
    expect(screen.getByText('Start work')).toBeTruthy();
    expect(localStorage.getItem('vf.arrived.j1')).toBe('1');
  });
});
