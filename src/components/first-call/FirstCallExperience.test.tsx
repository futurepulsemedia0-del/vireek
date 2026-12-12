import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FirstCallExperience } from './FirstCallExperience';
import { mergeSession } from '@/lib/firstCallView';
import type { FirstCallSession } from '@/lib/firstCall';

const { invoke, upsert, vapi, handlers } = vi.hoisted(() => {
  const handlers: Record<string, () => void> = {};
  return {
    handlers,
    invoke: vi.fn(),
    upsert: vi.fn(),
    vapi: { stop: vi.fn(), removeAllListeners: vi.fn(), start: vi.fn(async () => null), on: (e: string, fn: () => void) => { handlers[e] = fn; } },
  };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'member' }, profile: null }) }));
vi.mock('@/lib/vapi', () => ({ getVapiClient: () => vapi, VAPI_DEMO_ASSISTANT_ID: 'demo' }));
vi.mock('@/lib/realtime', () => ({ useRealtimeSubscription: () => undefined }));
vi.mock('@/components/sarah/SarahOrb', () => ({ SarahOrb: () => null }));
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: async () => ({ data: 'owner', error: null }), functions: { invoke }, auth: { getSession: async () => ({ data: { session: null } }) }, from: () => ({ upsert }) },
}));

const modules = import.meta.glob('../../locales/*/firstCall.json', { eager: true, import: 'default' }) as Record<string, object>;
const flat = (o: object, p = ''): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[p + k, v] as [string, string]] : flat(v as object, `${p}${k}.`)));
const slots = (v: string) => (v.match(/{{\w+}}/g) ?? []).join();

describe('firstCall locales', () => {
  const en = new Map(flat(modules['../../locales/en/firstCall.json']));
  it('ships 9 languages with identical keys and placeholders', () => {
    expect(Object.keys(modules)).toHaveLength(9);
    for (const m of Object.values(modules)) {
      const got = flat(m);
      expect(got.map(([k]) => k).sort()).toEqual([...en.keys()].sort());
      for (const [k, v] of got) expect(slots(v), k).toBe(slots(en.get(k)!));
    }
  });
});

describe('mergeSession', () => {
  const s = (o: Partial<FirstCallSession>) => ({ id: 'a', status: 'ringing', answered_at: null, ...o }) as FirstCallSession;
  it('never moves backwards or loses a timestamp', () => {
    expect(mergeSession(s({}), s({ status: 'created' }))?.status).toBe('ringing');
    expect(mergeSession(s({ status: 'in_call', answered_at: 't' }), s({ status: 'completed' }))?.answered_at).toBe('t');
    expect(mergeSession(s({}), s({ id: 'b', status: 'completed' }))?.id).toBe('a');
  });
});

describe('teammate view', () => {
  it('skips business setup, validates the number and shows a localised refusal', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: 'not_allowed' }) } } });
    render(<MemoryRouter><FirstCallExperience /></MemoryRouter>);
    const input = await screen.findByLabelText('Your mobile number');
    fireEvent.click(screen.getByRole('button', { name: /Ring my phone/ }));
    expect(await screen.findByText(/full phone number/)).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '5125550123' } });
    fireEvent.click(screen.getByRole('button', { name: /Ring my phone/ }));
    await waitFor(() => expect(screen.getByText(/Ask the account owner/)).toBeTruthy());
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('browser call', () => {
  it('stays stopped when cancelled while still connecting', async () => {
    const session = { id: 'b', channel: 'browser', status: 'created', failure_code: null };
    invoke.mockImplementation(async (_n: string, { body }: { body: { action: string } }) => ({
      data: { session: body.action === 'cancel' ? { ...session, status: 'canceled', failure_code: 'canceled' } : session }, error: null,
    }));
    render(<MemoryRouter><FirstCallExperience /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /No signal/ }));
    await waitFor(() => expect(vapi.start).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    vapi.stop.mockClear();
    handlers['call-start']();
    expect(vapi.stop).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'End call' })).toBeNull();
  });
});
