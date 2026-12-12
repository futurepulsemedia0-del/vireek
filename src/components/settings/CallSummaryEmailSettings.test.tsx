import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import en from '@/locales/en/callSummaryEmail.json';

const h = vi.hoisted(() => ({
  auth: { user: { id: 'u1' } as { id: string } | null, isOwner: true },
  flag: true,
  toast: vi.fn(),
  prefs: { data: null as unknown, error: null as unknown },
  sent: { data: null as unknown, error: null as unknown },
  upsert: vi.fn(),
  prefsCalls: 0,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/hooks/useFeatureFlag', () => ({
  useFeatureFlags: () => ({ ready: true, isEnabled: (k: string) => k === 'call_summary_email' && h.flag }),
}));
vi.mock('@/i18n/callSummaryEmailNamespace', async () => {
  const dict = (await import('@/locales/en/callSummaryEmail.json')).default as Record<string, string>;
  const t = (k: string, o?: Record<string, unknown>) =>
    Object.entries(o ?? {}).reduce((s, [a, b]) => s.replace(`{{${a}}}`, String(b)), dict[k] ?? k);
  return { useCallSummaryEmailT: () => ({ t, language: 'en' }) };
});
vi.mock('@/lib/supabase', () => {
  const chain = (get: () => unknown) => {
    const c: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit']) c[m] = () => c;
    c.maybeSingle = () => Promise.resolve(get());
    return c;
  };
  return {
    supabase: {
      from: (table: string) => {
        if (table === 'call_summary_email_prefs') {
          return { ...chain(() => { h.prefsCalls += 1; return h.prefs; }), upsert: h.upsert };
        }
        return chain(() => h.sent);
      },
    },
  };
});

import { CallSummaryEmailSettings } from '@/components/settings/CallSummaryEmailSettings';

const sw = (name: string) => screen.getByRole('switch', { name });
const ready = () => screen.findByRole('switch', { name: en.enabledTitle });

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  h.auth = { user: { id: 'u1' }, isOwner: true };
  h.flag = true;
  h.prefs = { data: null, error: null };
  h.sent = { data: null, error: null };
  h.prefsCalls = 0;
  h.upsert.mockResolvedValue({ error: null });
});

describe('<CallSummaryEmailSettings />', () => {
  it('renders nothing while the flag is off', () => {
    h.flag = false;
    const { container } = render(<CallSummaryEmailSettings />);
    expect(container.firstChild).toBeNull();
    expect(h.prefsCalls).toBe(0);
  });

  it('renders nothing for a non-owner and never loads the owner settings', () => {
    h.auth = { user: { id: 'u2' }, isOwner: false };
    const { container } = render(<CallSummaryEmailSettings />);
    expect(container.firstChild).toBeNull();
    expect(h.prefsCalls).toBe(0);
  });

  it('shows a loading placeholder, then the defaults when the owner has no saved row', async () => {
    const { container } = render(<CallSummaryEmailSettings />);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    const main = await ready();
    expect(main.getAttribute('aria-checked')).toBe('true');
    expect(sw(en.teamTitle).getAttribute('aria-checked')).toBe('false');
    expect(sw(en.phoneTitle).getAttribute('aria-checked')).toBe('true');
    expect(sw(en.spamTitle).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText(en.minTitle) as HTMLSelectElement).value).toBe('10');
    expect(screen.queryByText(/Last summary sent/)).toBeNull();
  });

  it('shows the last sent time when there is one', async () => {
    h.sent = { data: { sent_at: '2027-04-02T10:00:00Z' }, error: null };
    render(<CallSummaryEmailSettings />);
    await ready();
    expect(screen.getByText(/Last summary sent/)).toBeTruthy();
  });

  it('shows an error with a working retry', async () => {
    h.prefs = { data: null, error: { message: 'boom' } };
    render(<CallSummaryEmailSettings />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(en.loadError);
    h.prefs = { data: { enabled: false, include_team: true, min_duration_seconds: 30, skip_spam: false, include_caller_phone: false }, error: null };
    fireEvent.click(screen.getByRole('button', { name: en.retry }));
    const main = await ready();
    expect(main.getAttribute('aria-checked')).toBe('false');
  });

  it('hides the detail rows while the main switch is off', async () => {
    h.prefs = { data: { enabled: false, include_team: false, min_duration_seconds: 10, skip_spam: true, include_caller_phone: true }, error: null };
    render(<CallSummaryEmailSettings />);
    await ready();
    expect(screen.queryByRole('switch', { name: en.teamTitle })).toBeNull();
    expect(screen.queryByLabelText(en.minTitle)).toBeNull();
  });

  it('saves a toggle for the signed-in owner only, upserting on user_id', async () => {
    render(<CallSummaryEmailSettings />);
    await ready();
    fireEvent.click(sw(en.teamTitle));
    await waitFor(() => expect(h.upsert).toHaveBeenCalledTimes(1));
    const [payload, opts] = h.upsert.mock.calls[0];
    expect(payload).toMatchObject({ user_id: 'u1', enabled: true, include_team: true, min_duration_seconds: 10, skip_spam: true, include_caller_phone: true });
    expect(opts).toEqual({ onConflict: 'user_id' });
    expect(sw(en.teamTitle).getAttribute('aria-checked')).toBe('true');
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('saves the minimum duration chosen in the select', async () => {
    render(<CallSummaryEmailSettings />);
    await ready();
    fireEvent.change(screen.getByLabelText(en.minTitle), { target: { value: '60' } });
    await waitFor(() => expect(h.upsert).toHaveBeenCalled());
    expect(h.upsert.mock.calls[0][0]).toMatchObject({ min_duration_seconds: 60 });
  });

  it('keeps a stored non-standard duration selectable', async () => {
    h.prefs = { data: { enabled: true, include_team: false, min_duration_seconds: 45, skip_spam: true, include_caller_phone: true }, error: null };
    render(<CallSummaryEmailSettings />);
    await ready();
    expect((screen.getByLabelText(en.minTitle) as HTMLSelectElement).value).toBe('45');
  });

  it('rolls the switch back and shows an error toast when saving fails', async () => {
    h.upsert.mockResolvedValue({ error: { message: 'denied' } });
    render(<CallSummaryEmailSettings />);
    await ready();
    fireEvent.click(sw(en.teamTitle));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(en.saveError, 'error'));
    expect(sw(en.teamTitle).getAttribute('aria-checked')).toBe('false');
  });
});
