import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const setMode = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/callRouting', async () => ({ ...(await vi.importActual<typeof import('@/lib/callRouting')>('@/lib/callRouting')), setRoutingLiveMode: (...a: unknown[]) => setMode(...a) }));

import { LiveModePanel } from './LiveModePanel';
import { RoutingConflictError, createStarterConfig, type RoutingContext, type RoutingRecord } from '@/lib/callRouting';

const config = createStarterConfig('UTC');
const ctx: RoutingContext = { assistantName: 'Sarah', businessHours: null, holidays: [], members: [], businessTimezone: 'Europe/Berlin' };
const record = (over: Partial<RoutingRecord> = {}): RoutingRecord => ({ draft: config, published: config, publishedVersion: 1, liveMode: 'off', publishedAt: null, updatedAt: 't1', ...over });

const renderPanel = (rec: RoutingRecord | null, extra: Partial<Parameters<typeof LiveModePanel>[0]> = {}) => {
  const onChanged = vi.fn();
  const onConflict = vi.fn();
  render(<LiveModePanel accountOwnerId="owner" userId="user" record={rec} config={config} ctx={ctx} onChanged={onChanged} onConflict={onConflict} {...extra} />);
  return { onChanged, onConflict };
};

beforeEach(() => {
  setMode.mockReset();
  toast.mockReset();
});

describe('LiveModePanel', () => {
  it('is locked until a flow is published', () => {
    renderPanel(record({ published: null }));
    expect(screen.getAllByRole('radio').every((r) => r.matches(':disabled'))).toBe(true); // disabled via the surrounding <fieldset>
    expect((screen.getByRole('button', { name: /apply/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('warns when the flow time zone differs from the business profile', () => {
    renderPanel(record());
    expect(screen.getByRole('status').textContent).toContain('Europe/Berlin');
  });

  it('shadow applies immediately', async () => {
    setMode.mockResolvedValue(record({ liveMode: 'shadow', updatedAt: 't2' }));
    const { onChanged } = renderPanel(record());
    fireEvent.click(screen.getByRole('radio', { name: /shadow/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(setMode).toHaveBeenCalledWith('owner', 'user', 'shadow', 't1');
  });

  it('live asks for confirmation first', async () => {
    setMode.mockResolvedValue(record({ liveMode: 'live', updatedAt: 't2' }));
    renderPanel(record());
    fireEvent.click(screen.getByRole('radio', { name: /^live/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(setMode).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: /switch on/i }));
    await waitFor(() => expect(setMode).toHaveBeenCalledWith('owner', 'user', 'live', 't1'));
  });

  it('a concurrent edit triggers the conflict handler instead of overwriting', async () => {
    setMode.mockRejectedValue(new RoutingConflictError());
    const { onConflict } = renderPanel(record());
    fireEvent.click(screen.getByRole('radio', { name: /shadow/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(onConflict).toHaveBeenCalled());
  });

  it('a database rejection shows the mapped message', async () => {
    setMode.mockRejectedValue({ code: '23514' });
    renderPanel(record());
    fireEvent.click(screen.getByRole('radio', { name: /shadow/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/published flow/i), 'error'));
  });
});
