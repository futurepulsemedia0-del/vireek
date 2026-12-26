import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntegrationsMarquee, MARQUEE_ITEMS } from '@/components/sections/IntegrationsMarquee';
import { INTEGRATION_EVIDENCE } from '@/components/sections/integrationsMarquee.evidence';
import { SWAP_MS } from '@/components/ui/LogoWall';

const renderSection = () => render(<MemoryRouter><IntegrationsMarquee /></MemoryRouter>);
const names = () => Array.from(screen.getByTestId('logo-wall').querySelectorAll('.logo-wall__layer:not(.logo-wall__layer--out)'), (n) => n.textContent);
const tick = () => act(() => { vi.advanceTimersByTime(SWAP_MS); });

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('Integrations logo wall', () => {
  it('has an honest heading and a complete accessible list', () => {
    renderSection();
    expect(screen.getByRole('region', { name: /works with the tools you already use/i })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Supported integrations' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(MARQUEE_ITEMS.map((i) => i.name));
    expect(document.body.textContent ?? '').not.toMatch(/trusted by|our partners|official partner/i);
  });

  it('keeps six distinct brands visible and reaches every brand', () => {
    vi.useFakeTimers();
    renderSection();
    const seen = new Set(names());
    for (let i = 0; i < MARQUEE_ITEMS.length * 2; i += 1) {
      tick();
      expect(new Set(names()).size).toBe(6);
      names().forEach((n) => seen.add(n));
    }
    expect(seen.size).toBe(MARQUEE_ITEMS.length);
  });

  it('can be paused and resumed (WCAG 2.2.2)', () => {
    vi.useFakeTimers();
    renderSection();
    const before = names();
    fireEvent.click(screen.getByRole('button', { name: /pause logo motion/i }));
    tick();
    expect(names()).toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: /play logo motion/i }));
    tick();
    expect(names()).not.toEqual(before);
  });

  it('keeps hidden tiles out of the tab order', () => {
    renderSection();
    screen.getByTestId('logo-wall').querySelectorAll('a').forEach((a) => expect(a).toHaveAttribute('tabindex', '-1'));
  });

  it('shows a static list of links when motion is reduced', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
    });
    renderSection();
    const list = screen.getByRole('list', { name: 'Supported integrations' });
    expect(within(list).getAllByRole('link')).toHaveLength(MARQUEE_ITEMS.length);
    expect(screen.queryByRole('button', { name: /logo motion/i })).toBeNull();
  });

  it('has existing code behind every brand shown', () => {
    expect(Object.keys(INTEGRATION_EVIDENCE).sort()).toEqual(MARQUEE_ITEMS.map((i) => i.id).sort());
    Object.values(INTEGRATION_EVIDENCE).flat().forEach((f) => expect(existsSync(join(process.cwd(), f)), f).toBe(true));
  });
});
