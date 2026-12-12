import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createElement, forwardRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom cannot finish exit animations, so AnimatePresence mode="wait" would never mount the next state.
vi.mock('framer-motion', () => {
  const strip = ({ children, initial, animate, exit, whileInView, viewport, transition, ...rest }: Record<string, unknown>) => ({ children, rest });
  const motion = new Proxy({}, {
    get: (_t, tag: string) => forwardRef((props: Record<string, unknown>, ref) => {
      const { children, rest } = strip(props);
      return createElement(tag, { ...(rest as object), ref }, children as never);
    }),
  });
  return { motion, AnimatePresence: ({ children }: { children: unknown }) => children };
});

class IOStub { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
vi.stubGlobal('IntersectionObserver', IOStub);

type Handler = (...a: unknown[]) => void;
const handlers: Record<string, Handler> = {};
const fakeVapi = {
  on: vi.fn((ev: string, fn: Handler) => { handlers[ev] = fn; }),
  removeAllListeners: vi.fn(),
  start: vi.fn(async () => null),
  stop: vi.fn(),
  setMuted: vi.fn(),
};
vi.mock('@/lib/vapi', () => ({ getVapiClient: () => fakeVapi, VAPI_DEMO_ASSISTANT_ID: 'demo-assistant' }));
const gate = vi.fn();
vi.mock('@/lib/demo/demoClient', async (orig) => ({ ...(await orig<typeof import('@/lib/demo/demoClient')>()), requestDemoVoiceSession: (...a: unknown[]) => gate(...a) }));

import { VoiceDemoCard } from './VoiceDemoCard';

function mic(impl: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(impl) } });
}
const okMic = () => Promise.resolve({ getTracks: () => [{ stop: vi.fn() }] });
const mount = () => render(<MemoryRouter><VoiceDemoCard /></MemoryRouter>);
const clickStart = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /talk to sarah live/i })); }); };

beforeEach(() => { vi.clearAllMocks(); for (const k of Object.keys(handlers)) delete handlers[k]; gate.mockResolvedValue({ ok: true, maxDurationSeconds: 90 }); mic(okMic); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('VoiceDemoCard', () => {
  it('shows the AI notice and the provider/privacy line before any call', () => {
    mount();
    expect(screen.getByText(/answered by AI, not a recording/i)).toBeTruthy();
    expect(screen.getByText(/streamed to our voice provider/i)).toBeTruthy();
  });
  it('explains an unsupported browser without spending admission budget', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    mount(); await clickStart();
    expect(screen.getAllByText(/can't capture audio/i).length).toBeGreaterThan(0);
    expect(gate).not.toHaveBeenCalled();
  });
  it('a denied microphone never calls the gate or Vapi', async () => {
    mic(() => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })));
    mount(); await clickStart();
    expect(screen.getAllByText(/microphone access is blocked/i).length).toBeGreaterThan(0);
    expect(gate).not.toHaveBeenCalled();
    expect(fakeVapi.start).not.toHaveBeenCalled();
  });
  it('a gate rejection shows the localized limit message and never starts Vapi', async () => {
    gate.mockResolvedValue({ ok: false, code: 'rate_limited', retryAfterSeconds: 120 });
    mount(); await clickStart();
    expect(screen.getAllByText(/about 2 min/i).length).toBeGreaterThan(0);
    expect(fakeVapi.start).not.toHaveBeenCalled();
  });
  it('admitted call starts with the server-chosen max duration and shows time left', async () => {
    mount(); await clickStart();
    expect(fakeVapi.start).toHaveBeenCalledWith('demo-assistant', { maxDurationSeconds: 90 });
    await act(async () => { handlers['call-start'](); });
    expect(screen.getAllByText('Sarah is live').length).toBeGreaterThan(0);
    expect(screen.getByText('1:30 left')).toBeTruthy();
  });
  it('hangs up by itself shortly after the limit', async () => {
    vi.useFakeTimers();
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /talk to sarah live/i })); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { handlers['call-start'](); });
    await act(async () => { vi.advanceTimersByTime(93_000); });
    expect(fakeVapi.stop).toHaveBeenCalled();
    await act(async () => { handlers['call-end'](); });
    expect(screen.getByText(/demo time is up/i)).toBeTruthy();
  });
  it('a Vapi error shows a generic message, not provider internals', async () => {
    mount(); await clickStart();
    await act(async () => { handlers['error']({ error: { message: 'SECRET-PROVIDER-DETAIL' } }); });
    expect(screen.getAllByText(/call couldn't start/i).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('SECRET-PROVIDER-DETAIL');
  });
  it('stops the call on unmount only when this widget owns one', async () => {
    const idle = mount(); idle.unmount();
    expect(fakeVapi.stop).not.toHaveBeenCalled();
    const live = mount(); await clickStart();
    await act(async () => { handlers['call-start'](); });
    live.unmount();
    expect(fakeVapi.stop).toHaveBeenCalledTimes(1);
  });
});
