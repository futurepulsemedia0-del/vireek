// SSR render of the per-call decision reason and the opt-in mismatch note (standard vi.mock; primitives replaced by stand-ins).
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import en from '@/locales/en/voiceResilience.json';

vi.mock('lucide-react', () => { const i = () => null; return { AlertTriangle: i, CheckCircle2: i, PhoneForwarded: i, RefreshCw: i, ShieldAlert: i }; });
vi.mock('@/components/ui/Button', () => ({ Button: ({ children }: { children?: React.ReactNode }) => <button>{children}</button> }));
vi.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> }));

import { LadderStatusPanel } from './LadderStatusPanel';

const get = (k: string) => k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], en) as string | undefined;
const t = (k: string, o?: Record<string, unknown>) => (get(k) ?? `MISSING:${k}`).replace(/\{\{(\w+)\}\}/g, (_, n) => String(o?.[n] ?? ''));
const base = { org: null, platform_level: 2 as const, since: null, checks: [] };
const row = { call_sid: 'CA1', level: 2 as const, outcome: 'voicemail' as const, is_emergency: false, created_at: '2026-11-05T09:00:00Z' };
const render = (calls: object[]) => renderToStaticMarkup(<LadderStatusPanel t={t} status={{ ...base, recent_fallback_calls: calls as never }} now={0} onRefresh={() => {}} formatDate={(s) => s} />);

describe('LadderStatusPanel decision record', () => {
  it('shows the reason line for a recorded decision, nothing for legacy rows', () => {
    const h = render([{ ...row, decision_reason: 'engine_no_answer', org_opted_in: true }, { ...row, call_sid: 'CA2' }]);
    expect(h).toContain('Reason: The assistant did not answer, so backup took over');
    expect(h.match(/Reason:/g)).toHaveLength(1);
    expect(h).not.toContain('MISSING:');
    expect(h).not.toContain('role="note"');
  });
  it('unknown reason strings never leak raw text', () => {
    const h = render([{ ...row, decision_reason: '<script>x</script>' }]);
    expect(h).toContain('Reason: Not recorded');
    expect(h).not.toContain('<script>');
  });
  it('shows the mismatch note when calls arrive with opt-in off', () => {
    const h = render([{ ...row, decision_reason: 'ladder_level', org_opted_in: false }]);
    expect(h).toContain('role="note"');
    expect(h).toContain('Calls are arriving but the setting is off.');
    expect(h).not.toContain('MISSING:');
  });
});
