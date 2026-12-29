import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeskPage } from './DeskPage';
import { resolvePromise } from '@/lib/promises';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'o@x.test' }, profile: { full_name: 'Owner' }, isOwner: true, permissions: {} }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/callQueueData', () => ({
  loadQueueSnapshot: vi.fn(async () => ({ candidates: [], outcomes: [], businessName: 'Acme', failedSources: [] })),
  logQueueOutcome: vi.fn(), releaseSendKey: vi.fn(),
}));
vi.mock('@/lib/promises', () => ({
  fetchPromises: vi.fn(async () => [{ id: 'p1', status: 'pending', category: 'callback', promise_text: 'Call back about the heater', customer_name: 'Chen', customer_phone: null, due_at: null, call_id: null, created_at: '2026-01-01T00:00:00Z' }]),
  resolvePromise: vi.fn(async () => undefined),
}));
vi.mock('@/lib/tasksApi', () => ({ fetchTasks: vi.fn(async () => []), fetchAssignees: vi.fn(async () => []), completeTask: vi.fn() }));

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const mount = async () => { render(<MemoryRouter><DeskPage /></MemoryRouter>); await flush(); };

describe('DeskPage', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); vi.mocked(resolvePromise).mockClear(); });
  afterEach(() => { vi.useRealTimers(); });

  it('lists real rows from the sources', async () => {
    await mount();
    expect(screen.getAllByText('Call back about the heater · Chen').length).toBeGreaterThan(0);
  });

  it('writes nothing when Undo is used', async () => {
    await mount();
    fireEvent.keyDown(document.body, { key: 'e' });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(resolvePromise).not.toHaveBeenCalled();
  });

  it('writes once after the undo window', async () => {
    await mount();
    fireEvent.keyDown(document.body, { key: 'e' });
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    expect(resolvePromise).toHaveBeenCalledTimes(1);
    expect(resolvePromise).toHaveBeenCalledWith('p1', 'fulfilled', '');
  });
});
