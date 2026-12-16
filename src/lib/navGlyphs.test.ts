import { describe, expect, it } from 'vitest';
import { NAV_GLYPHS, NAV_GLYPH_NAMES, type GlyphLayerKind } from '@/lib/navGlyphs';
import { NAV_ITEMS, type MegaLink } from '@/lib/headerNav';

const TONES = ['accent', 'cta', 'info', 'success', 'warning'];
const KINDS: GlyphLayerKind[] = ['fl', 'f', 'l', 'd'];
const PATH_CHARS = /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,-]+$/;

const allLinks = (): MegaLink[] =>
  NAV_ITEMS.flatMap((item) => (item.panel ? item.panel.groups.flatMap((g) => g.links) : []));

describe('nav glyph set', () => {
  it('every glyph has well-formed layers and at least one drawn stroke', () => {
    for (const name of NAV_GLYPH_NAMES) {
      const layers = NAV_GLYPHS[name];
      expect(layers.length, name).toBeGreaterThan(0);
      for (const [kind, d] of layers) {
        expect(KINDS, `${name}: kind`).toContain(kind);
        expect(d, `${name}: path`).toMatch(PATH_CHARS);
      }
      expect(layers.some(([k]) => k !== 'f'), `${name}: has an outline or dot`).toBe(true);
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
});
