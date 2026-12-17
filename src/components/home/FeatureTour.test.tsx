import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/locales/en/home.json';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { FeatureTour, TOUR_ITEMS, TOUR_KEYS, TOUR_TRADES, computeTourLayout } from './FeatureTour';

// Real strings from locales/en/home.json through a real i18next instance, so a missing key fails a test.
vi.mock('@/i18n/homeNamespace', async () => {
  const i18next = (await import('i18next')).default;
  const resources = (await import('@/locales/en/home.json')).default;
  const inst = i18next.createInstance();
  await inst.init({ lng: 'en', resources: { en: { home: resources } }, ns: ['home'], defaultNS: 'home', interpolation: { escapeValue: false }, returnNull: false });
  const t = inst.getFixedT('en', 'home');
  return { useHomeT: () => ({ t, language: 'en' }) };
});
vi.mock('@/lib/homeAnalytics', () => ({ trackHomeCta: vi.fn() }));

const ui = () => render(<MemoryRouter><FeatureTour /></MemoryRouter>);
const tabs = () => screen.getAllByRole('tab');
const selected = () => tabs().findIndex((t) => t.getAttribute('aria-selected') === 'true');
const fill = () => document.querySelector<HTMLElement>('.ft-fill');
// jsdom has neither AnimationEvent nor PointerEvent: give the events the fields the component reads.
const animationEnd = (el: Element, animationName: string) => {
  const ev = new Event('animationend', { bubbles: true });
  Object.defineProperty(ev, 'animationName', { value: animationName });
  fireEvent(el, ev);
};
const endFill = () => animationEnd(fill()!, 'ft-fill');
if (typeof window.PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) { super(type, init); this.pointerType = init.pointerType ?? 'mouse'; }
  }
  (window as unknown as { PointerEvent: typeof PointerEventPolyfill }).PointerEvent = PointerEventPolyfill;
}

function stubMotion(reduce: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: reduce && q.includes('prefers-reduced-motion'), media: q, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => { stubMotion(false); vi.mocked(trackHomeCta).mockClear(); });
afterEach(() => { document.documentElement.removeAttribute('dir'); document.documentElement.className = ''; });

describe('computeTourLayout', () => {
  const visible = (l: ReturnType<typeof computeTourLayout>) => l.widths.map((w, i) => ({ w, x: l.offsets[i]!, i })).filter((c) => !l.hidden[c.i]);

  it('puts the open card at the start of the row and fills the row exactly', () => {
    const l = computeTourLayout(1104, 520, 12, 4);
    const shown = visible(l);
    expect(l.offsets[4]).toBe(0);
    expect(shown.length).toBeGreaterThan(3);
    expect(shown.reduce((a, c) => a + c.w, 0) + l.gap * (shown.length - 1)).toBe(1104);
    expect(l.widths[4]).toBeGreaterThan(520);
  });

  it('shrinks the cards after the open one, in order, and loops past the last card', () => {
    const l = computeTourLayout(1104, 520, 12, 10); // 11, 0, 1, 2 ... follow card 10
    const after = [11, 0, 1, 2].map((i) => l.widths[i]!);
    expect(l.hidden[11]).toBe(false);
    expect(l.hidden[0]).toBe(false);
    for (let i = 1; i < after.length; i++) expect(after[i]!).toBeLessThanOrEqual(after[i - 1]!);
    expect(l.offsets[11]!).toBeGreaterThan(l.widths[10]!);
    expect(l.offsets[0]!).toBeGreaterThan(l.offsets[11]!);
  });

  it('parks the previous card before the start edge and the far cards after the end edge', () => {
    const l = computeTourLayout(1104, 520, 12, 5);
    expect(l.hidden[4]).toBe(true);
    expect(l.offsets[4]! + l.widths[4]!).toBeLessThanOrEqual(0);
    l.hidden.forEach((h, i) => { if (h) expect(l.offsets[i]! + l.widths[i]! <= 0 || l.offsets[i]! >= 1104, `card ${i}`).toBe(true); });
    expect(l.hidden.filter(Boolean).length).toBe(12 - visible(l).length);
  });

  it('keeps a wide open card on a narrow row and still fits exactly', () => {
    const l = computeTourLayout(760, 500, 12, 5);
    const shown = visible(l);
    expect(shown.length).toBeGreaterThanOrEqual(2);
    expect(l.widths[5]).toBeGreaterThanOrEqual(520);
    expect(shown.reduce((a, c) => a + c.w, 0) + l.gap * (shown.length - 1)).toBe(760);
  });

  it('shows the open card plus slivers on phones and never returns a negative width, at either end of the row', () => {
    for (const a of [0, 11]) {
      const l = computeTourLayout(360, 470, 12, a);
      expect(l.mobile).toBe(true);
      expect(l.widths.every((w) => w >= 0)).toBe(true);
      expect(visible(l).length).toBeGreaterThanOrEqual(2);
      expect(l.widths[a]).toBeGreaterThan(250);
    }
  });

  it('gives the whole row to the open card when nothing else fits, and survives a single card', () => {
    expect(computeTourLayout(90, 400, 12, 3).widths[3]).toBe(90);
    const one = computeTourLayout(800, 400, 1, 0);
    expect(one.widths[0]).toBe(800);
    expect(one.hidden[0]).toBe(false);
  });

  it('keeps the scene scale inside its limits for extreme sizes', () => {
    for (const [w, h] of [[300, 300], [1600, 900], [640, 440]] as const) {
      const { scale } = computeTourLayout(w, h, 12, 0);
      expect(scale).toBeGreaterThanOrEqual(0.5);
      expect(scale).toBeLessThanOrEqual(1.2);
    }
  });
});

describe('content', () => {
  it('has every string the component asks for, in every trade', () => {
    for (const k of TOUR_KEYS) for (const f of ['short', 'title', 'line', 'desc', 'cta'] as const) expect((en.tour.items as Record<string, Record<string, string>>)[k]?.[f], `${k}.${f}`).toBeTruthy();
    const fields = Object.keys(en.tour.trades.hvac);
    for (const tr of TOUR_TRADES) expect(Object.keys((en.tour.trades as Record<string, object>)[tr]!).sort(), tr).toEqual([...fields].sort());
    expect(en.tour.ui.slots).toHaveLength(8);
    expect(en.tour.ui.lanes).toHaveLength(5);
  });

  it('every card link points at a route that exists in App.tsx', () => {
    const app = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf8');
    for (const it of TOUR_ITEMS) expect(app, it.href).toContain(`path="${it.href}"`);
  });

  it('keeps the copy plain: no hype words, no exclamation marks, no price promises', () => {
    const text = JSON.stringify(en.tour);
    expect(text).not.toMatch(/\b(?:Unlock|Supercharge|AI-powered|Revolutioni[sz]e|Seamless(?:ly)?)\b/);
    expect(text).not.toContain('!');
    expect(text).not.toMatch(/\b(?:guarantee|always|never miss)\b/i);
  });

  it('shows only claims the product supports: weather is current conditions, not a forecast', () => {
    expect(JSON.stringify(en.tour.items.wx)).not.toMatch(/forecast|rain/i);
    expect(en.tour.items.urgent.desc).toContain('Professional and above');
    expect(en.tour.items.board.desc).toContain('Professional and above');
  });
});

describe('<FeatureTour />', () => {
  it('renders a labelled carousel with one tab per feature and the first one open', () => {
    ui();
    expect(screen.getByRole('region', { name: en.tour.title })).toHaveAttribute('aria-roledescription', 'carousel');
    expect(tabs()).toHaveLength(TOUR_KEYS.length);
    expect(selected()).toBe(0);
    expect(screen.getByRole('heading', { level: 3, name: en.tour.items.call.line })).toBeInTheDocument();
    expect(screen.getByText(en.tour.note)).toBeInTheDocument();
  });

  it('opens a feature from its tab and links its button to the matching page', () => {
    ui();
    fireEvent.click(screen.getByRole('tab', { name: en.tour.items.sms.short }));
    expect(selected()).toBe(4);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', tabs()[4]!.id);
    expect(within(panel).getByRole('link', { name: new RegExp(en.tour.items.sms.cta) })).toHaveAttribute('href', '/features/sms-text-back');
  });

  it('wraps around with the previous and next buttons', () => {
    ui();
    fireEvent.click(screen.getByRole('button', { name: en.tour.controls.prev }));
    expect(selected()).toBe(TOUR_KEYS.length - 1);
    fireEvent.click(screen.getByRole('button', { name: en.tour.controls.next }));
    expect(selected()).toBe(0);
  });

  it('supports arrow, Home and End keys on the tab list, with a roving tabindex', () => {
    ui();
    const list = screen.getByRole('tablist');
    tabs()[0]!.focus();
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(selected()).toBe(1);
    expect(document.activeElement).toBe(tabs()[1]);
    expect(tabs().filter((t) => t.tabIndex === 0)).toHaveLength(1);
    fireEvent.keyDown(list, { key: 'End' });
    expect(selected()).toBe(TOUR_KEYS.length - 1);
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(selected()).toBe(0);
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(selected()).toBe(TOUR_KEYS.length - 1);
    fireEvent.keyDown(list, { key: 'Home' });
    expect(selected()).toBe(0);
  });

  it('swaps the arrow keys in right-to-left pages', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    ui();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' });
    expect(selected()).toBe(1);
  });

  it('switches the example trade and keeps the chips announced as pressed', () => {
    const { container } = ui();
    expect(container.textContent).toContain(en.tour.trades.hvac.issue);
    fireEvent.click(screen.getByRole('button', { name: en.tour.trades.plumbing.name }));
    expect(screen.getByRole('button', { name: en.tour.trades.plumbing.name })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: en.tour.trades.hvac.name })).toHaveAttribute('aria-pressed', 'false');
    expect(container.textContent).toContain(en.tour.trades.plumbing.issue);
    expect(container.textContent).not.toContain(en.tour.trades.hvac.issue);
    expect(container.querySelector('section')).toHaveAttribute('data-trade', 'plumbing');
  });

  it('renders a scene for every feature without leaving raw translation keys on screen', () => {
    const { container } = ui();
    for (let i = 0; i < TOUR_KEYS.length; i++) {
      fireEvent.click(tabs()[i]!);
      const scene = container.querySelector('.ft-scene')!;
      expect(scene, TOUR_KEYS[i]).not.toBeNull();
      expect(scene.textContent!.length, TOUR_KEYS[i]).toBeGreaterThan(5);
      expect(container.textContent, TOUR_KEYS[i]).not.toMatch(/tour\.(ui|trades|items)\./);
    }
  });

  it('keeps every illustration out of the accessibility tree', () => {
    const { container } = ui();
    const cards = container.querySelectorAll('.ft-card');
    expect(cards).toHaveLength(TOUR_KEYS.length);
    cards.forEach((c) => expect(c).toHaveAttribute('aria-hidden', 'true'));
    expect(container.querySelectorAll('.ft-card button, .ft-card a, .ft-card [tabindex]')).toHaveLength(0);
  });

  it('opens a card by clicking it, and ignores a click on the open card', () => {
    const { container } = ui();
    fireEvent.click(container.querySelectorAll('.ft-card')[6]!);
    expect(selected()).toBe(6);
    fireEvent.click(container.querySelectorAll('.ft-card')[6]!);
    expect(selected()).toBe(6);
  });

  it('moves on swipe, and reverses the direction in right-to-left pages', () => {
    const { container } = ui();
    const track = container.querySelector('.ft-track')!;
    fireEvent.pointerDown(track, { clientX: 300, clientY: 100 });
    fireEvent.pointerUp(track, { clientX: 200, clientY: 105 });
    expect(selected()).toBe(1);
    fireEvent.pointerDown(track, { clientX: 100, clientY: 100 });
    fireEvent.pointerUp(track, { clientX: 300, clientY: 100 });
    expect(selected()).toBe(0);
    fireEvent.pointerDown(track, { clientX: 100, clientY: 100 });
    fireEvent.pointerUp(track, { clientX: 130, clientY: 100 });
    expect(selected()).toBe(0); // too short
    fireEvent.pointerDown(track, { clientX: 100, clientY: 100 });
    fireEvent.pointerUp(track, { clientX: 200, clientY: 400 });
    expect(selected()).toBe(0); // mostly vertical: a page scroll
  });

  it('reports the card button click to analytics', () => {
    ui();
    fireEvent.click(screen.getByRole('link', { name: new RegExp(en.tour.items.call.cta) }));
    expect(trackHomeCta).toHaveBeenCalledWith('tour_cta', { item: 'call' });
  });
});

describe('autoplay', () => {
  it('advances when the progress bar finishes and starts over on the next card', () => {
    ui();
    expect(fill()).toHaveAttribute('data-run', 'true');
    act(() => endFill());
    expect(selected()).toBe(1);
    expect(tabs()[1]!.contains(fill())).toBe(true);
    for (let i = 0; i < TOUR_KEYS.length - 1; i++) act(() => endFill());
    expect(selected()).toBe(0);
  });

  it('ignores animation events that are not the progress bar', () => {
    ui();
    animationEnd(fill()!, 'ft-rise');
    expect(selected()).toBe(0);
  });

  it('stops when the visitor presses pause, and says so to assistive technology', () => {
    ui();
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-live', 'off');
    fireEvent.click(screen.getByRole('button', { name: en.tour.controls.pause }));
    expect(screen.getByRole('button', { name: en.tour.controls.play })).toBeInTheDocument();
    expect(fill()).toHaveAttribute('data-hold', 'true');
    act(() => endFill());
    expect(selected()).toBe(0);
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-live', 'polite');
    fireEvent.click(screen.getByRole('button', { name: en.tour.controls.play }));
    expect(fill()).toHaveAttribute('data-hold', 'false');
  });

  it('holds while the mouse is over the section and resumes when it leaves', () => {
    const { container } = ui();
    const section = container.querySelector('section')!;
    fireEvent.pointerEnter(section, { pointerType: 'mouse' });
    expect(fill()).toHaveAttribute('data-hold', 'true');
    fireEvent.pointerLeave(section);
    expect(fill()).toHaveAttribute('data-hold', 'false');
    fireEvent.pointerEnter(section, { pointerType: 'touch' });
    expect(fill()).toHaveAttribute('data-hold', 'false');
  });

  it('never autoplays when the OS asks for reduced motion', () => {
    stubMotion(true);
    ui();
    expect(screen.queryByRole('button', { name: en.tour.controls.pause })).toBeNull();
    expect(fill()).toHaveAttribute('data-run', 'false');
    act(() => endFill());
    expect(selected()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: en.tour.controls.next }));
    expect(selected()).toBe(1);
  });

  it('never autoplays when the Accessibility Center reduces motion', () => {
    document.documentElement.classList.add('a11y-reduce-motion');
    ui();
    expect(screen.queryByRole('button', { name: en.tour.controls.pause })).toBeNull();
    expect(fill()).toHaveAttribute('data-run', 'false');
  });
});

describe('photos, speed and links', () => {
  it('shows /images/spotlight/<key>.webp on the open card and drops it when the file is missing', () => {
    const { container } = ui();
    const img = container.querySelector<HTMLImageElement>('img.ft-photo')!;
    expect(img.getAttribute('src')).toBe('/images/spotlight/call.webp');
    fireEvent.error(img);
    expect(container.querySelector('img.ft-photo')).toBeNull();
    expect(container.querySelector('.ft-card[data-open="true"]')).toHaveAttribute('data-photo', 'false');
  });

  it('marks the card as having a photo once the photo has loaded', () => {
    const { container } = ui();
    fireEvent.load(container.querySelector('img.ft-photo')!);
    expect(container.querySelector('.ft-card[data-open="true"]')).toHaveAttribute('data-photo', 'true');
  });

  it('runs at 3 seconds per card and lets the visitor choose 2 or 5', () => {
    const { container } = ui();
    const section = container.querySelector('section')!;
    expect(section.style.getPropertyValue('--ft-dur')).toBe('3s');
    expect(screen.getByRole('button', { name: '3s' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '2s' }));
    expect(section.style.getPropertyValue('--ft-dur')).toBe('2s');
    expect(screen.getByRole('button', { name: '2s' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '3s' })).toHaveAttribute('aria-pressed', 'false');
  });
  
  it('links each card to the page it describes', () => {
    const href = Object.fromEntries(TOUR_ITEMS.map((i) => [i.key, i.href]));
    expect(href).toMatchObject({
      intake: '/features/lead-qualification', dm: '/features/whatsapp-instagram-dm', trades: '/industries',
      proof: '/case-studies', secure: '/security', plans: '/pricing',
    });
  });
});
