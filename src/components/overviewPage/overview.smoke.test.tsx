import { describe, expect, it, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import en from '@/locales/en/overview.json';
import fa from '@/locales/fa/overview.json';
import { makeFmt } from '@/lib/overview/fmt';
import { buildDays, buildModel, buildQueue, buildRows, briefFacts, type RangeSel } from '@/lib/overview/model';
import type { Call } from '@/lib/supabase';
import type { Ctx } from './types';
import { KpiBand, AttentionCard, BriefCard, Header } from './sections';
import { VolumeCard, OutcomesCard, HeatCard } from './cards';
import { RecentCalls } from './RecentCalls';

const toast = vi.fn();
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

const NOW = new Date(2026, 11, 21, 14, 30);
const mk = (lang: 'en' | 'fa'): Ctx => {
  const dict = (lang === 'fa' ? fa : en) as Record<string, string>;
  const t = (k: string, v: Record<string, string | number> = {}) => (dict[k] ?? dict[k + '_other'] ?? k).replace(/\{\{(\w+)\}\}/g, (_, x) => String(({ assistant: 'Sarah', ...v } as Record<string, string | number>)[x] ?? ''));
  return { t, fmt: makeFmt(lang === 'fa' ? 'fa-IR-u-ca-gregory' : 'en-US'), lang, rtl: lang === 'fa', now: NOW, locale: lang, canMoney: true };
};
const call = (i: number, o: Partial<Call>): Call => ({ id: 'id' + i, status: 'booked', call_datetime: new Date(2026, 11, 21 - (i % 20), 8 + (i % 12)).toISOString(), duration_seconds: 90 + i, tags: [], is_emergency: false, caller_name: 'Caller ' + i, caller_phone: '+1555000' + i, transcript: 'Agent: Hi\nCaller: Hello', ...o }) as Call;
const calls = Array.from({ length: 40 }, (_, i) => call(i, i % 7 === 0 ? { status: 'missed' } : i % 5 === 0 ? { status: 'new_lead' } : i === 3 ? { is_emergency: true } : {}));
const rows = buildRows(calls, [], [], null, NOW), days = buildDays(rows, 300), queue = buildQueue(rows, new Set());
const wrap = (n: ReactNode) => <MemoryRouter>{n}</MemoryRouter>;

beforeAll(() => {
  class RO { observe() {} unobserve() {} disconnect() {} }
  (globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 640 });
});

describe.each(['en', 'fa'] as const)('Overview sections (%s)', (lang) => {
  const c = mk(lang);
  for (const range of [{ kind: 'today' }, { kind: '30d' }, { kind: 'custom', a: 40, b: 55 }] as RangeSel[]) {
    it(`renders every card for range ${range.kind}`, () => {
      const M = buildModel(range, rows, days, NOW, 300);
      const noop = vi.fn();
      const { container } = render(wrap(<>
        <KpiBand c={c} M={M} onKpi={noop} hasError={false} />
        <AttentionCard c={c} queue={queue} onCall={noop} onDone={noop} onOpenCalls={noop} onShowAll={noop} />
        <BriefCard c={c} rowsFacts={briefFacts(rows, queue)} queue={queue} busy={false} at="" onBuild={noop} />
        <VolumeCard c={c} M={M} days={days} tab="volume" onTab={noop} onBrush={noop} showTable onToggle={noop} />
        <VolumeCard c={c} M={M} days={days} tab="hour" onTab={noop} onBrush={noop} showTable={false} onToggle={noop} />
        <OutcomesCard c={c} M={M} onFilter={noop} showTable onToggle={noop} />
        <HeatCard c={c} M={M} showTable onToggle={noop} />
      </>));
      expect(container.querySelectorAll('svg').length).toBeGreaterThan(5);
      expect(container.textContent).not.toMatch(/NaN|undefined|\{\{/);
    });
  }
  it('header shows no raw keys', () => {
    const { container } = render(<Header c={c} mode="active" rangeLabel="x" open={2} updatedAt={null} isEmergency={false} rangeExpanded={false} onRange={() => {}} onReview={() => {}} />);
    expect(container.textContent).not.toMatch(/\{\{|^ctx$/);
  });
});

describe('RecentCalls', () => {
  it('filters, expands, opens menu + drawer and reviews', async () => {
    const c = mk('en'); const onReview = vi.fn().mockResolvedValue(true);
    let filters = new Set<string>();
    const props = () => ({ c, rows, assistant: 'Sarah', newestId: null, filters, setFilters: (f: Set<string>) => { filters = f; }, limit: 12, setLimit: vi.fn(), onReview, onSpam: vi.fn().mockResolvedValue(true), onRevert: vi.fn().mockResolvedValue(true) });
    const { container, rerender } = render(wrap(<RecentCalls {...props()} />));
    expect(container.querySelectorAll('tr.ov-data-row')).toHaveLength(12);
    fireEvent.click(screen.getAllByLabelText('Show transcript')[0]);
    expect(container.querySelector('.ov-row-detail')).not.toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /actions for/i })[0]);
    expect(await screen.findByRole('menu')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(within(container).getByRole('button', { name: c.t('f_booked') }));
    rerender(wrap(<RecentCalls {...props()} />));
    expect(container.querySelectorAll('tr.ov-data-row').length).toBeGreaterThan(0);
    fireEvent.click(container.querySelector('.ov-c-caller button')!);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/NaN|undefined/);
  });
});
