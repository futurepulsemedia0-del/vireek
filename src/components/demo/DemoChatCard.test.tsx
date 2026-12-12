import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement, forwardRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class IOStub { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
vi.stubGlobal('IntersectionObserver', IOStub);
Element.prototype.scrollTo = vi.fn() as never;

vi.mock('framer-motion', () => {
  const motion = new Proxy({}, {
    get: (_t, tag: string) => forwardRef((props: Record<string, unknown>, ref) => {
      const { children, initial, animate, exit, whileInView, whileHover, whileTap, viewport, transition, ...rest } = props;
      return createElement(tag, { ...(rest as object), ref }, children as never);
    }),
  });
  return { motion, AnimatePresence: ({ children }: { children: unknown }) => children, useReducedMotion: () => true };
});
vi.mock('@/components/chat/ChatVisuals', () => ({
  MessageBubble: ({ children, role }: { children: unknown; role: string }) => createElement('div', { 'data-role': role }, children as never),
  OnlineDot: () => null,
  TypingIndicator: () => createElement('div', { role: 'status' }, 'thinking'),
}));
const stream = vi.fn();
vi.mock('@/lib/aiStream', () => ({ streamAiChat: (...args: unknown[]) => stream(...args) }));

import { DemoChatCard } from './DemoChatCard';

beforeEach(() => { stream.mockReset(); });
afterEach(cleanup);

const type = (text: string) => {
  fireEvent.change(screen.getByLabelText(/type a message to sarah/i), { target: { value: text } });
  fireEvent.submit(screen.getByLabelText(/type a message to sarah/i).closest('form')!);
};

describe('DemoChatCard', () => {
  it('shows the localized opening message and the AI notice', () => {
    render(<DemoChatCard />);
    expect(screen.getByText(/Hi, this is Sarah!/)).toBeTruthy();
    expect(screen.getByText(/not a human/i)).toBeTruthy();
  });
  it('sends message, history and the UI locale to demo-chat and renders streamed text', async () => {
    stream.mockImplementation(async (o: { onDelta: (d: string) => void; onDone: () => void }) => { o.onDelta('Sure, '); o.onDelta('what is the address?'); o.onDone(); });
    render(<DemoChatCard />);
    await act(async () => { type('My sink is leaking'); });
    const call = stream.mock.calls[0][0];
    expect(call.functionName).toBe('demo-chat');
    expect(call.message).toBe('My sink is leaking');
    expect(call.extraBody).toEqual({ locale: 'en' });
    expect(call.history[0].role).toBe('assistant');
    expect(screen.getByText('Sure, what is the address?')).toBeTruthy();
  });
  it('turns a rate-limit code into a localized message with minutes, never the raw server text', async () => {
    stream.mockImplementation(async (o: { onError: (m: string, c?: string, r?: number) => void }) => o.onError('RAW SERVER TEXT', 'rate_limited', 300));
    render(<DemoChatCard />);
    await act(async () => { type('hello'); });
    expect(screen.getByRole('alert').textContent).toMatch(/about 5 min/);
    expect(document.body.textContent).not.toContain('RAW SERVER TEXT');
  });
  it('a missing code (network failure) shows the network message; input is re-enabled', async () => {
    stream.mockImplementation(async (o: { onError: (m: string) => void }) => o.onError('x'));
    render(<DemoChatCard />);
    await act(async () => { type('hello'); });
    expect(screen.getByRole('alert').textContent).toMatch(/trouble responding/i);
    expect((screen.getByLabelText(/type a message to sarah/i) as HTMLInputElement).disabled).toBe(false);
  });
  it('ignores a second submit while a reply is in flight', async () => {
    let finish!: () => void;
    stream.mockImplementation((o: { onDone: () => void }) => new Promise<void>((r) => { finish = () => { o.onDone(); r(); }; }));
    render(<DemoChatCard />);
    await act(async () => { type('one'); });
    await act(async () => { type('two'); });
    expect(stream).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
  });
});
