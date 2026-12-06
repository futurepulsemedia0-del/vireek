import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const list = vi.fn();
const create = vi.fn();
const measure = vi.fn();
const close = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/successPlanApi', () => ({
  listPlanGoals: (...a: unknown[]) => list(...a),
  createPlanGoal: (...a: unknown[]) => create(...a),
  measureMetric: (...a: unknown[]) => measure(...a),
  closePlanGoal: (...a: unknown[]) => close(...a),
  updatePlanGoal: vi.fn(),
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

import { AccountSuccessPlanSection } from './AccountSuccessPlanSection';

const goal = {
  id: 'g1', goal: 'Recover after-hours revenue', metricKey: 'recovered_revenue_measured', currency: 'USD', baseline: 100000,
  baselineNote: null, target: 300000, reviewDate: '2099-01-01', status: 'active', reviewNote: null, current: 200000, closedAt: null,
};

beforeEach(() => { list.mockReset(); create.mockReset(); measure.mockReset(); close.mockReset(); toast.mockReset(); });

describe('AccountSuccessPlanSection', () => {
  it('shows loading, then the goal with baseline, live value, target and progress', async () => {
    list.mockResolvedValue([goal]);
    render(<AccountSuccessPlanSection accountId="a1" />);
    expect(await screen.findByText('Recover after-hours revenue')).toBeInTheDocument();
    expect(screen.getByText('$1,000.00')).toBeInTheDocument();
    expect(screen.getByText('$2,000.00')).toBeInTheDocument();
    expect(screen.getByText('$3,000.00')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    expect(list).toHaveBeenCalledWith('a1');
  });

  it('says plainly that no goals are generated when the plan is empty', async () => {
    list.mockResolvedValue([]);
    render(<AccountSuccessPlanSection accountId="a1" />);
    expect(await screen.findByText(/none are generated/i)).toBeInTheDocument();
  });

  it('shows an error state with a retry that reloads', async () => {
    list.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce([]);
    render(<AccountSuccessPlanSection accountId="a1" />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/none are generated/i)).toBeInTheDocument();
  });

  it('blocks an invalid goal client-side and never calls the API', async () => {
    list.mockResolvedValue([]);
    render(<AccountSuccessPlanSection accountId="a1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^add goal$/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /^add goal$/i }).at(-1)!);
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(create).not.toHaveBeenCalled();
  });

  it('creates a goal from staff-typed values only', async () => {
    list.mockResolvedValue([]);
    create.mockResolvedValue('new-id');
    render(<AccountSuccessPlanSection accountId="a1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^add goal$/i }));
    fireEvent.change(screen.getByLabelText(/^goal$/i), { target: { value: 'Save the front desk time' } });
    fireEvent.change(screen.getByLabelText(/^metric$/i), { target: { value: 'saved_minutes_estimated' } });
    fireEvent.change(screen.getByLabelText(/baseline \(minutes\)/i), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText(/target \(minutes\)/i), { target: { value: '600' } });
    fireEvent.change(screen.getByLabelText(/review date/i), { target: { value: '2099-01-01' } });
    fireEvent.click(screen.getAllByRole('button', { name: /^add goal$/i }).at(-1)!);
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith('a1', expect.objectContaining({ metricKey: 'saved_minutes_estimated', currency: null, baseline: 60, target: 600 }));
  });

  it('fills the baseline from the ledger only when staff ask, and keeps it editable', async () => {
    list.mockResolvedValue([]);
    measure.mockResolvedValue(4500);
    render(<AccountSuccessPlanSection accountId="a1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^add goal$/i }));
    fireEvent.change(screen.getByLabelText(/^metric$/i), { target: { value: 'recovered_revenue_measured' } });
    fireEvent.change(screen.getByLabelText(/^currency$/i), { target: { value: 'usd' } });
    expect(measure).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /use current value/i }));
    await waitFor(() => expect(screen.getByLabelText(/^baseline$/i)).toHaveValue('45.00'));
    expect(measure).toHaveBeenCalledWith('a1', 'recovered_revenue_measured', 'USD');
  });

  it('closes a goal with the chosen outcome', async () => {
    list.mockResolvedValue([goal]);
    close.mockResolvedValue(undefined);
    render(<AccountSuccessPlanSection accountId="a1" />);
    fireEvent.click(await screen.findByRole('button', { name: /close goal/i }));
    fireEvent.change(screen.getByLabelText(/outcome/i), { target: { value: 'missed' } });
    fireEvent.click(screen.getAllByRole('button', { name: /^close goal$/i }).at(-1)!);
    await waitFor(() => expect(close).toHaveBeenCalledWith('g1', 'missed', null));
  });
});
