import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { update, eq, toast, refreshProfile, profile } = vi.hoisted(() => {
  const eq = vi.fn();
  const update = vi.fn(() => ({ eq }));
  return {
    eq, update, toast: vi.fn(), refreshProfile: vi.fn(async () => {}),
    profile: { id: 'p1', escalation_enabled: true, escalation_phone: '', escalation_mode: 'warm_transfer' as 'warm_transfer' | 'barge_in' },
  };
});
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ update }) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile, refreshProfile }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

import { EscalationSettings } from '@/components/settings/EscalationSettings';

beforeEach(() => {
  update.mockClear(); eq.mockReset(); eq.mockResolvedValue({ error: null }); toast.mockReset(); refreshProfile.mockClear();
  profile.escalation_phone = ''; profile.escalation_mode = 'warm_transfer'; profile.escalation_enabled = true;
});
afterEach(cleanup);

const type = (value: string) => fireEvent.change(screen.getByLabelText('Escalation number'), { target: { value } });

describe('EscalationSettings', () => {
  it('rejects a number that is not valid, without writing to the database', async () => {
    render(<EscalationSettings />);
    type('12345');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Enter the number in international format, for example +15551234567.', 'error'));
    expect(update).not.toHaveBeenCalled();
  });

  it('stores a US-formatted number as E.164 so the voice transfer can use it', async () => {
    render(<EscalationSettings />);
    type('(555) 123-4567');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ escalation_enabled: true, escalation_phone: '+15551234567', escalation_mode: 'warm_transfer' }));
    expect(eq).toHaveBeenCalledWith('id', 'p1');
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Escalation settings saved.', 'success'));
    expect(refreshProfile).toHaveBeenCalled();
  });

  it('accepts an international number as typed', async () => {
    render(<EscalationSettings />);
    type('+44 20 7946 0958');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ escalation_phone: '+442079460958' })));
  });

  it('reports a failed save', async () => {
    eq.mockResolvedValue({ error: { message: 'x' } });
    render(<EscalationSettings />);
    type('+15551234567');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Could not save escalation settings. Please try again.', 'error'));
    expect(refreshProfile).not.toHaveBeenCalled();
  });

  it('explains the briefing plan requirement for warm transfer and switches to barge-in copy', () => {
    render(<EscalationSettings />);
    expect(screen.getByText('The spoken briefing needs the Professional plan or higher. On other plans the call is transferred directly.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Barge-in' }));
    expect(screen.getByText('Barge-in:')).toBeInTheDocument();
    expect(screen.queryByText(/Professional plan/)).toBeNull();
  });

  it('turning escalation off with an empty number saves without validation errors', async () => {
    profile.escalation_enabled = false;
    render(<EscalationSettings />);
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ escalation_enabled: false, escalation_phone: null, escalation_mode: 'warm_transfer' }));
  });
});
