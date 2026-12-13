import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import i18n from '@/i18n';

const m = vi.hoisted(() => ({
  toast: vi.fn(),
  load: vi.fn(),
  log: vi.fn(),
  send: vi.fn(),
  keys: 0,
  issued: new Map<string, string>(),
  released: [] as string[],
}));

vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: m.toast }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/callQueueData', () => ({
  loadQueueSnapshot: m.load,
  logQueueOutcome: m.log,
  sendQueueSms: m.send,
  // same contract as the real registry: one key per item until it is released
  sendKeyFor: (itemKey: string) => {
    if (!m.issued.has(itemKey)) m.issued.set(itemKey, `test-key-${String(++m.keys).padStart(12, '0')}`);
    return m.issued.get(itemKey) as string;
  },
  releaseSendKey: (itemKey: string) => { m.issued.delete(itemKey); m.released.push(itemKey); },
}));

import { CallQueuePage } from './CallQueuePage';

const snapshot = {
  candidates: [
    {
      key: 'callback:revenue_recovery_events:abc',
      reason: 'callback',
      sourceTable: 'revenue_recovery_events',
      sourceId: 'abc',
      customerName: 'Sam Rivera',
      phone: '5550102030',
      valueCents: 25000,
      occurredAt: new Date(Date.now() - 3_600_000).toISOString(),
      detail: 'Missed call',
      ctaHref: null,
    },
  ],
  outcomes: [],
  businessName: 'Acme HVAC',
  failedSources: [],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <CallQueuePage />
    </MemoryRouter>,
  );
}

async function openTextPanel() {
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /^Text$/ }));
  return screen.findByRole('button', { name: /Send text/ });
}

beforeEach(() => {
  m.toast.mockReset();
  m.log.mockReset().mockResolvedValue(undefined);
  m.send.mockReset();
  m.load.mockReset().mockResolvedValue(snapshot);
  m.keys = 0;
  m.issued.clear();
  m.released.length = 0;
});

describe('CallQueuePage one-click text', () => {
  it('passes the item key and a session idempotency key, then logs the outcome', async () => {
    m.send.mockResolvedValue({ deferred: false, sendAt: null });
    fireEvent.click(await openTextPanel());
    await waitFor(() => expect(m.log).toHaveBeenCalledTimes(1));
    const args = m.send.mock.calls[0];
    expect(args[3]).toBe('callback:revenue_recovery_events:abc');
    expect(args[4]).toMatch(/^test-key-/);
    expect(m.log.mock.calls[0][0]).toMatchObject({ outcome: 'texted', channel: 'sms' });
    expect(m.toast).toHaveBeenCalledWith('Logged: Sent a text', 'success');
    expect(m.released).toEqual(['callback:revenue_recovery_events:abc']);
  });

  it('AC1: a deferred text is reported as scheduled, not as sent', async () => {
    m.send.mockResolvedValue({ deferred: true, sendAt: '2029-01-02T15:00:00Z' });
    fireEvent.click(await openTextPanel());
    await waitFor(() => expect(m.log).toHaveBeenCalledTimes(1));
    const msg = m.toast.mock.calls.map((c) => String(c[0])).find((t) => /scheduled/i.test(t));
    expect(msg).toMatch(/not been delivered/);
    expect(m.toast).not.toHaveBeenCalledWith('Logged: Sent a text', 'success');
  });

  it('a server refusal shows the error and logs nothing', async () => {
    m.send.mockRejectedValue(new Error('This customer opted out of texts.'));
    fireEvent.click(await openTextPanel());
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith('This customer opted out of texts.', 'error'));
    expect(m.log).not.toHaveBeenCalled();
  });

  it('AC2: retrying after the outcome log failed reuses the SAME idempotency key (server replays, no second text)', async () => {
    m.send.mockResolvedValue({ deferred: false, sendAt: null });
    m.log.mockRejectedValueOnce(new Error('db down')).mockResolvedValue(undefined);
    fireEvent.click(await openTextPanel());
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith('db down', 'error'));
    // the optimistic row is rolled back, the item is back and the panel is closed: reopen and resend
    fireEvent.click(await screen.findByRole('button', { name: /^Text$/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Send text/ }));
    await waitFor(() => expect(m.send).toHaveBeenCalledTimes(2));
    expect(m.send.mock.calls[1][4]).toBe(m.send.mock.calls[0][4]);
    await waitFor(() => expect(m.log).toHaveBeenCalledTimes(2));
  });

  it('AC7: renders in the selected language (fa) and translates a server refusal by its reason code', async () => {
    await i18n.changeLanguage('fa');
    try {
      m.send.mockRejectedValue(Object.assign(new Error('This customer opted out of texts.'), { reason: 'OPTED_OUT' }));
      renderPage();
      expect(await screen.findByRole('heading', { name: 'صف تماس' })).toBeTruthy();
      fireEvent.click(await screen.findByRole('button', { name: 'پیامک' }));
      fireEvent.click(await screen.findByRole('button', { name: /ارسال پیامک/ }));
      await waitFor(() => expect(m.toast).toHaveBeenCalledWith('این مشتری دریافت پیامک را لغو کرده است.', 'error'));
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
