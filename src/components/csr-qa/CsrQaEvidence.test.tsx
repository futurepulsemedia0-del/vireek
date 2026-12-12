import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CsrQaEvidence } from './CsrQaEvidence';

const maybeSingle = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) },
}));

const clips = [{ dimension: 'greeting', startTurn: 2, endTurn: 3, note: 'strength' }] as never;
const TRANSCRIPT = 'AI: Thanks for calling.\nUser: How much is it?\nAgent: Hi, this is Dana.\nUser: My unit stopped working.';

describe('CsrQaEvidence', () => {
  beforeEach(() => maybeSingle.mockReset());

  it('shows only the human turns of the clip, using whole-transcript numbering', async () => {
    maybeSingle.mockResolvedValue({ data: { transcript: TRANSCRIPT }, error: null });
    render(<CsrQaEvidence callId="c1" clips={clips} />);
    expect(await screen.findByText('Hi, this is Dana.')).toBeTruthy();
    expect(screen.getByText('My unit stopped working.')).toBeTruthy();
    expect(screen.queryByText('Thanks for calling.')).toBeNull();
    expect(screen.queryByText('How much is it?')).toBeNull();
  });

  it('says so when the viewer cannot read the call text', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    render(<CsrQaEvidence callId="c1" clips={clips} />);
    await waitFor(() => expect(screen.getByText(/not available to you/i)).toBeTruthy());
  });

  it('shows a retryable error instead of an empty box', async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'x' } }).mockResolvedValueOnce({ data: { transcript: TRANSCRIPT }, error: null });
    render(<CsrQaEvidence callId="c1" clips={clips} />);
    const retry = await screen.findByRole('button', { name: /try again/i });
    retry.click();
    expect(await screen.findByText('Hi, this is Dana.')).toBeTruthy();
  });
});
