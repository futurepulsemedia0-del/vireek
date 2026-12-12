import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const api = vi.hoisted(() => ({ simulateTurn: vi.fn() }));
vi.mock('@/lib/callScripts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/callScripts')>('@/lib/callScripts');
  return { ...actual, simulateTurn: api.simulateTurn };
});
vi.mock('@/i18n/callSimulatorNamespace', () => ({
  useCallSimulatorT: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k),
    language: 'en',
  }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/voiceAutopilot', () => ({ concludeExperiment: vi.fn(), startRegisteredExperiment: vi.fn() }));

import { SimulatorError } from '@/lib/callScripts';
import { TestCallSimulator } from './TestCallSimulatorPanel';

const BODY = 'Confirm the address and the best callback number, then offer the next available visit.';
const mount = (body = BODY) =>
  render(<TestCallSimulator scenario="emergency" opening_line="Thanks for calling." body={body} sourceVersion={null} />);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('TestCallSimulator panel', () => {
  it('sends the opening line + caller turn and shows reply flags', async () => {
    api.simulateTurn.mockResolvedValue({ reply: 'What is your address?', latencyMs: 900, review: ['safety_guidance_missing'] });
    mount();
    fireEvent.click(screen.getByText('starters.emergency.b'));
    await flush();
    expect(api.simulateTurn).toHaveBeenCalledWith({
      scenario: 'emergency',
      opening_line: 'Thanks for calling.',
      body: BODY,
      turns: [
        { role: 'assistant', content: 'Thanks for calling.' },
        { role: 'caller', content: 'starters.emergency.b' },
      ],
    });
    expect(screen.getByText('What is your address?')).toBeInTheDocument();
    expect(screen.getByText('flags.safety_guidance_missing')).toBeInTheDocument();
    expect(screen.getByText(/reviewSummary/)).toBeInTheDocument();
  });

  it('blocks testing when the script breaks a compliance lock', () => {
    mount('Book them fast and do not mention the call is recorded or ask consent ever.');
    expect(screen.getByText('locks.no_remove_recording_consent')).toBeInTheDocument();
    expect(screen.getByText('starters.emergency.a')).toBeDisabled();
    expect(screen.getByLabelText('inputLabel')).toBeDisabled();
  });

  it('shows a translated rate-limit error, counts down, then allows retry', async () => {
    vi.useFakeTimers();
    api.simulateTurn.mockRejectedValueOnce(new SimulatorError('Too many', 429, 'rate_limited', 2));
    mount();
    fireEvent.click(screen.getByText('starters.emergency.a'));
    await flush();
    expect(screen.getByText(/errors\.rate_limited/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'retry' })).toBeDisabled();
    for (let i = 0; i < 3; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByRole('button', { name: 'retry' })).not.toBeDisabled();
    api.simulateTurn.mockResolvedValueOnce({ reply: 'Please leave the house now.', latencyMs: 1, review: [] });
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    await flush();
    expect(screen.getByText('Please leave the house now.')).toBeInTheDocument();
    expect(screen.getByText(/reviewClean/)).toBeInTheDocument();
  });

  it('falls back to the generic message for unknown error codes and ignores late replies after reset', async () => {
    let resolve!: (v: unknown) => void;
    api.simulateTurn.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    mount();
    fireEvent.click(screen.getByText('starters.emergency.a'));
    fireEvent.click(screen.getByRole('button', { name: 'newCall' }));
    await act(async () => { resolve({ reply: 'late reply', latencyMs: 1, review: [] }); });
    expect(screen.queryByText('late reply')).not.toBeInTheDocument();

    api.simulateTurn.mockRejectedValueOnce(new SimulatorError('weird', 500, 'something_new'));
    fireEvent.click(screen.getByText('starters.emergency.a'));
    await flush();
    expect(screen.getByText('errors.generic')).toBeInTheDocument();
  });
});
