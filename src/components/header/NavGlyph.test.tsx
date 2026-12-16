import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { NavGlyph } from '@/components/header/NavGlyph';

describe('NavGlyph', () => {
  it('draws a decorative svg (hidden from assistive tech) inside a tinted tile', () => {
    const { container } = render(<NavGlyph glyph="lock" tone="info" />);
    const tile = container.querySelector('[data-nav-glyph="lock"]');
    expect(tile).not.toBeNull();
    expect(tile!.className).toContain('text-info-text');
    const svg = tile!.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(1);
  });

  it('falls back to the spark glyph and the accent tone', () => {
    const { container } = render(<NavGlyph />);
    expect(container.querySelector('[data-nav-glyph="spark"]')!.className).toContain('text-accent-text');
  });

  it('uses the larger size tokens for the mobile rows', () => {
    const { container } = render(<NavGlyph glyph="rocket" size="lg" />);
    expect(container.querySelector('svg')!.getAttribute('class')).toBe('icon-lg');
  });
});
