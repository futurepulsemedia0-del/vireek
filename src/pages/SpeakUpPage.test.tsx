import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));
vi.mock('@/lib/seo', () => ({ useSEO: () => undefined }));
const api = vi.hoisted(() => ({ fetchAvailability: vi.fn(), submitReport: vi.fn(), fetchStatus: vi.fn() }));
vi.mock('@/lib/speakUpApi', () => ({
  ...api,
  SpeakUpApiError: class extends Error { constructor(m: string, readonly code: string, readonly status: number) { super(m); } },
}));
import { SpeakUpPage } from './SpeakUpPage';

// @testing-library/user-event is not a dependency of this repo: plain fireEvent helpers instead.
const user = {
  click: async (el: HTMLElement) => { fireEvent.click(el); },
  type: async (el: HTMLElement, value: string) => { fireEvent.change(el, { target: { value } }); },
};
const renderPage = () => render(<MemoryRouter><SpeakUpPage /></MemoryRouter>);

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe('SpeakUpPage', () => {
  it('shows the loading state, then the closed state without a form when nobody can read reports', async () => {
    api.fetchAvailability.mockResolvedValue(false);
    renderPage();
    expect(screen.getByText(/Checking that this form is available/)).toBeInTheDocument();
    expect(await screen.findByText(/online form is not available/i)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Report a concern' })).toBeNull();
  });

  it('treats an availability error as closed (never shows a form it cannot back)', async () => {
    api.fetchAvailability.mockRejectedValue(new Error('x'));
    renderPage();
    expect(await screen.findByText(/online form is not available/i)).toBeInTheDocument();
  });

  it('states no retaliation or confidentiality promise while the legal text is pending', async () => {
    api.fetchAvailability.mockResolvedValue(true);
    renderPage();
    await screen.findByRole('form', { name: 'Report a concern' });
    expect(screen.getAllByText(/being prepared/).length).toBe(2);
  });

  it('validates before sending and does not call the API', async () => {
    api.fetchAvailability.mockResolvedValue(true);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Send report' }));
    expect(await screen.findByText(/Please fix 2 fields below/)).toBeInTheDocument();
    expect(api.submitReport).not.toHaveBeenCalled();
  });

  it('submits an anonymous report and shows the receipt once', async () => {
    api.fetchAvailability.mockResolvedValue(true);
    api.submitReport.mockResolvedValue({ ok: true, caseRef: 'SU-0A1B2C3D', accessCode: 'ABCD-EFGH-JKLM-NPQR-STUV' });
    renderPage();
    await user.click(await screen.findByRole('radio', { name: /Fraud or false records/ }));
    await user.type(screen.getByLabelText(/What happened/), 'A falsified record was entered into the system.');
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('SU-0A1B2C3D')).toBeInTheDocument();
    expect(screen.getByText('ABCD-EFGH-JKLM-NPQR-STUV')).toBeInTheDocument();
    expect(api.submitReport).toHaveBeenCalledTimes(1);
    expect(api.submitReport.mock.calls[0][0]).toMatchObject({ anonymous: true, category: 'fraud' });
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText('ABCD-EFGH-JKLM-NPQR-STUV')).toBeNull());
  });

  it('shows the server error and keeps what the person typed', async () => {
    api.fetchAvailability.mockResolvedValue(true);
    api.submitReport.mockRejectedValue(new Error('Too many attempts.'));
    renderPage();
    await user.click(await screen.findByRole('radio', { name: /Retaliation/ }));
    await user.type(screen.getByLabelText(/What happened/), 'I was moved off my team after raising a concern.');
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Too many attempts.')).toBeInTheDocument();
    expect(screen.getByLabelText(/What happened/)).toHaveValue('I was moved off my team after raising a concern.');
  });

  it('asks for contact details only when anonymity is switched off', async () => {
    api.fetchAvailability.mockResolvedValue(true);
    renderPage();
    await screen.findByRole('form', { name: 'Report a concern' });
    expect(screen.queryByLabelText(/Email or phone/)).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: /Report anonymously/ }));
    expect(screen.getByLabelText(/Email or phone/)).toBeInTheDocument();
  });

  it('looks up status and shows the outcome label and feedback', async () => {
    api.fetchAvailability.mockResolvedValue(true);
    api.fetchStatus.mockResolvedValue({ ok: true, status: 'closed', outcome: 'unsubstantiated', createdAt: '2030-01-01T00:00:00Z', acknowledgedAt: '2030-01-02T00:00:00Z', closedAt: '2030-01-09T00:00:00Z', feedback: 'Thank you, we reviewed this.', feedbackAt: null });
    renderPage();
    await user.type(screen.getByLabelText('Case reference'), 'SU-0A1B2C3D');
    await user.type(screen.getByLabelText('Access code'), 'ABCD-EFGH-JKLM-NPQR-STUV');
    await user.click(screen.getByRole('button', { name: 'Check status' }));
    expect(await screen.findByText('Concern not substantiated')).toBeInTheDocument();
    expect(screen.getByText('Thank you, we reviewed this.')).toBeInTheDocument();
  });
});
