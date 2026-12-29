import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const data = {
  cases: [{ id: 'c1', invitation_id: 'i1', survey_type: 'nps', score: 2, severity: 'critical', status: 'open', customer_name: 'Test Person', customer_phone: '+100', customer_email: null, comment: 'late', assigned_to: null, cause: null, review_threat: false, remedy_cents: null, remedy_requested_cents: null, created_at: new Date().toISOString(), updated_at: 'x' }],
  invitations: [{ id: 'i1', survey_type: 'nps', status: 'responded', score: 2, technician_id: 't', responded_at: new Date().toISOString(), customer_name: 'Test Person' }],
  templates: [], techNames: { t: 'Tech One' }, callbacks: [], claims: [], failed: {},
};
vi.mock('@/lib/customerExperienceApi', () => ({ fetchCxData: async () => data, patchCase: vi.fn(), CaseConflictError: class extends Error {} }));
vi.mock('@/contexts/AuthContext', () => { const a = { user: { id: 'u' }, isOwner: true, permissions: {}, profile: { id: 'o' }, teamMember: null }; return { useAuth: () => a }; });
vi.mock('@/contexts/ToastContext', () => { const t = { toast: () => {} }; return { useToast: () => t }; });
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/lib/realtime', () => ({ useRealtimeSubscription: () => 'connected' }));
vi.mock('@/components/surveys/SurveyTemplateEditor', () => ({ SurveyTemplateEditor: () => null }));

import { CustomerExperiencePage } from './CustomerExperiencePage';

describe('CustomerExperiencePage', () => {
  it('renders the desk and every tab', async () => {
    render(<MemoryRouter><CustomerExperiencePage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Test Person' })).toBeTruthy();
    for (const tab of ['Root causes', 'Warranty', 'Survey studio', 'Pulse', 'Technician ratings', 'Responses']) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getByRole('tabpanel').textContent!.length).toBeGreaterThan(5);
    }
  });
});
