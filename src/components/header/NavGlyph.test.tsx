import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { NavGlyph } from '@/components/header/NavGlyph';

describe('NavGlyph', () => {
  it('draws a decorative svg (hidden from assistive tech) inside an ink tile', () => {
    const { container } = render(<NavGlyph glyph="lock" tone="info" />);
    const tile = container.querySelector('[data-nav-glyph="lock"]');
    expect(tile).not.toBeNull();
    expect(tile!.className).toContain('bg-surface-inverse');
    const svg = tile!.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('viewBox')).toBe('0 0 32 32');
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(2);
  });

  it('is flat: no gradients, and the tone prop does not change the colour', () => {
    const { container } = render(
      <>
        <NavGlyph glyph="rocket" tone="info" />
        <NavGlyph glyph="rocket" tone="success" />
      </>,
    );
    expect(container.querySelectorAll('linearGradient')).toHaveLength(0);
    expect(container.querySelector('path[fill^="url(#"]')).toBeNull();
    const tiles = Array.from(container.querySelectorAll('[data-nav-glyph="rocket"]'));
    expect(tiles).toHaveLength(2);
    expect(tiles[0].innerHTML).toBe(tiles[1].innerHTML);
    expect(tiles[0].className).toBe(tiles[1].className);
  });

  it('colours the glyph with brand tokens only', () => {
    const { container } = render(<NavGlyph glyph="rocket" />);
    const classes = Array.from(container.querySelectorAll('svg path')).map((p) => p.getAttribute('class'));
    expect(classes.some((c) => c === 'text-on-inverse')).toBe(true);
    expect(classes.some((c) => c === 'text-accent-fill')).toBe(true);
    expect(classes.some((c) => c === 'text-surface-inverse')).toBe(true);
  });

  it('falls back to the spark glyph', () => {
    const { container } = render(<NavGlyph />);
    expect(container.querySelector('[data-nav-glyph="spark"]')).not.toBeNull();
  });

  it('uses the larger icon token for the mobile rows', () => {
    const { container } = render(<NavGlyph glyph="rocket" size="lg" />);
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('icon-lg');
  });
});
