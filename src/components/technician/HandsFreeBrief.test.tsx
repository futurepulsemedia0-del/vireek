import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import i18next from 'i18next';
import en from '@/locales/en/voiceLog.json';
import type { JobBrief } from '@/lib/technicianOS';

vi.mock('@/i18n/voiceLogNamespace', () => ({
  useVoiceLogT: () => ({ t: i18next.getFixedT('en', 'voiceLog'), language: 'en' }),
}));
import { HandsFreeBrief } from './HandsFreeBrief';

const brief = (job: Record<string, unknown> = {}): JobBrief => ({
  job: { id: 'j', customer_name: 'Ann', service_type: 'AC repair', safety_flag: true, safety_flag_note: 'Gas smell reported', job_status: 'en_route', ...job },
  customer: { name: 'Ann Lee' },
  equipment: [{ make: 'Trane', model: 'XR14', equipment_type: 'AC', install_date: '2019-05-01', warranty_expires_at: '2099-01-01' }],
  previous_notes: [], warranty_claims: [], likely_diagnosis: null, customer_preferences: [], parts_check: [],
} as unknown as JobBrief);

const spoken: Array<{ text: string; onend: (() => void) | null }> = [];
const speak = vi.fn((u: { text: string; onend: (() => void) | null }) => { spoken.push(u); });
const cancel = vi.fn();

beforeEach(async () => {
  await i18next.init({ lng: 'en', resources: { en: { voiceLog: en } }, ns: ['voiceLog'], defaultNS: 'voiceLog', interpolation: { escapeValue: false } });
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } });
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak, cancel } });
});
afterEach(() => { cleanup(); speak.mockClear(); cancel.mockClear(); spoken.length = 0; vi.unstubAllGlobals(); });

describe('HandsFreeBrief', () => {
  it('never speaks until the technician taps start', () => {
    render(<HandsFreeBrief brief={brief()} />);
    expect(speak).not.toHaveBeenCalled();
  });
  it('starts with the safety note, one short part at a time', () => {
    render(<HandsFreeBrief brief={brief()} />);
    fireEvent.click(screen.getByRole('button', { name: /Read the job summary/ }));
    expect(speak).toHaveBeenCalledTimes(1);
    expect(spoken[0].text).toContain('Gas smell reported');
  });
  it('moves to the next part when one finishes', () => {
    render(<HandsFreeBrief brief={brief()} />);
    fireEvent.click(screen.getByRole('button', { name: /Read the job summary/ }));
    spoken[0].onend?.();
    expect(speak).toHaveBeenCalledTimes(2);
    expect(spoken[1].text).not.toBe(spoken[0].text);
  });
  it('pause stops speech and resume repeats the same part', () => {
    render(<HandsFreeBrief brief={brief()} />);
    fireEvent.click(screen.getByRole('button', { name: /Read the job summary/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(cancel).toHaveBeenCalled();
    spoken[0].onend?.(); // a cancelled utterance may still fire onend on some engines: it must be ignored
    expect(speak).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(speak).toHaveBeenCalledTimes(2);
    expect(spoken[1].text).toBe(spoken[0].text);
  });
  it('renders nothing for an error payload', () => {
    const { container } = render(<HandsFreeBrief brief={{ error: 'forbidden' } as unknown as JobBrief} />);
    expect(container.textContent).toBe('');
  });
  it('has no axe violations (contrast is covered by the Playwright run)', async () => {
    const { container } = render(<HandsFreeBrief brief={brief()} />);
    const res = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(res.violations).toEqual([]);
  });
});
