import { describe, expect, it } from 'vitest';
import { GLYPH_KINDS, NAV_GLYPHS, NAV_GLYPH_NAMES } from '@/lib/navGlyphs';
import { NAV_ITEMS, type MegaLink } from '@/lib/headerNav';

const TONES = ['accent', 'cta', 'info', 'success', 'warning'];
const PATH_CHARS = /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,-]+$/;
/** Layer kinds that are light-only decoration; a glyph made only of these would have no body. */
const DECORATION = new Set(['h', 's', 'pf']);

const allLinks = (): MegaLink[] =>
  NAV_ITEMS.flatMap((item) => (item.panel ? item.panel.groups.flatMap((g) => g.links) : []));

describe('nav glyph set', () => {
  it('every glyph has well-formed layers', () => {
    for (const name of NAV_GLYPH_NAMES) {
      const layers = NAV_GLYPHS[name];
      expect(layers.length, name).toBeGreaterThan(0);
      for (const [kind, d] of layers) {
        expect(GLYPH_KINDS, `${name}: kind`).toContain(kind);
        expect(d, `${name}: path`).toMatch(PATH_CHARS);
      }
    }
  });

  it('every glyph is a lit object: a gradient body plus at least one light or shade layer', () => {
    for (const name of NAV_GLYPH_NAMES) {
      const kinds = NAV_GLYPHS[name].map(([k]) => k as string);
      expect(kinds.some((k) => !DECORATION.has(k)), `${name}: has a body`).toBe(true);
      expect(kinds.some((k) => k === 'b'), `${name}: has a gradient body`).toBe(true);
      expect(kinds.some((k) => k === 'h' || k === 's'), `${name}: has highlight or shade`).toBe(true);
    }
  });

  it('every sub-menu link and featured card has a known glyph and a palette tone', () => {
    for (const link of allLinks()) {
      expect(NAV_GLYPH_NAMES, link.label).toContain(link.glyph);
      expect(TONES, link.label).toContain(link.tone);
      expect(link, `${link.label}: old lucide icon removed`).not.toHaveProperty('icon');
    }
    for (const item of NAV_ITEMS) {
      const f = item.panel?.featured;
      if (!f) continue;
      expect(NAV_GLYPH_NAMES, f.title).toContain(f.glyph);
      expect(TONES, f.title).toContain(f.tone);
    }
  });

  it('no industry falls back to the generic spark glyph', () => {
    const industries = NAV_ITEMS.find((i) => i.id === 'industries')!.panel!.groups.flatMap((g) => g.links);
    expect(industries.length).toBeGreaterThan(0);
    for (const l of industries) expect(l.glyph, l.label).not.toBe('spark');
  });

  it('every glyph drawing is unique (no two sub-menu links share the same artwork)', () => {
    const seen = new Map<string, string>();
    for (const name of NAV_GLYPH_NAMES) {
      const key = JSON.stringify(NAV_GLYPHS[name]);
      expect(seen.get(key), `${name} duplicates ${seen.get(key)}`).toBeUndefined();
      seen.set(key, name);
    }
  });
});
