import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LESSON_IDS } from '@/lib/academyProgress';
import { useAcademyProgress } from './useAcademyProgress';

const db = vi.hoisted(() => ({ eq: vi.fn(), upsert: vi.fn(), rpc: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: db.eq }), upsert: db.upsert }), rpc: db.rpc },
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

const rows = (ids: readonly string[]) => ({ data: ids.map((lesson_id) => ({ lesson_id })), error: null });

beforeEach(() => {
  vi.resetAllMocks();
  db.eq.mockResolvedValue(rows([]));
  db.upsert.mockResolvedValue({ error: null });
  db.rpc.mockResolvedValue({ data: true, error: null });
});

describe('useAcademyProgress', () => {
  it('loads saved lessons and drops unknown ones', async () => {
    db.eq.mockResolvedValue(rows(['welcome', 'junk']));
    const { result } = renderHook(() => useAcademyProgress('u1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect([...result.current.completed]).toEqual(['welcome']);
  });

  it('reports a load failure and recovers on retry', async () => {
    db.eq.mockResolvedValueOnce({ data: null, error: new Error('down') });
    const { result } = renderHook(() => useAcademyProgress('u1'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
  });

  it('rolls back when saving fails', async () => {
    db.upsert.mockResolvedValue({ error: new Error('rls') });
    const { result } = renderHook(() => useAcademyProgress('u1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(() => result.current.markComplete('welcome'));
    expect(result.current.completed.has('welcome')).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.any(String), 'error');
  });

  it('writes once for a double click', async () => {
    const { result } = renderHook(() => useAcademyProgress('u1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(async () => {
      void result.current.markComplete('welcome');
      await result.current.markComplete('welcome');
    });
    expect(db.upsert).toHaveBeenCalledTimes(1);
  });

  it('requests the badge only after the last lesson is stored', async () => {
    db.eq.mockResolvedValue(rows(LESSON_IDS.slice(0, -1)));
    const { result } = renderHook(() => useAcademyProgress('u1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(db.rpc).not.toHaveBeenCalled();
    await act(() => result.current.markComplete(LESSON_IDS[LESSON_IDS.length - 1]));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('certificate'), 'success');
  });

  it("never shows one account's progress to the next", async () => {
    db.eq.mockResolvedValueOnce(rows(['welcome']));
    const { result, rerender } = renderHook(({ id }) => useAcademyProgress(id), { initialProps: { id: 'u1' } });
    await waitFor(() => expect(result.current.completed.size).toBe(1));
    rerender({ id: 'u2' });
    expect(result.current.completed.size).toBe(0);
  });

  it('keeps visitor progress in memory only', async () => {
    const { result } = renderHook(() => useAcademyProgress(null));
    await act(() => result.current.markComplete('welcome'));
    expect(result.current.completed.has('welcome')).toBe(true);
    expect(db.upsert).not.toHaveBeenCalled();
  });
});
