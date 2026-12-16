import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { NavGlyph } from '@/components/header/NavGlyph';

describe('NavGlyph', () => {
  it('draws a decorative svg (hidden from assistive tech) inside a lit tile', () => {
    const { container } = render(<NavGlyph glyph="lock" tone="info" />);
    const tile = container.querySelector('[data-nav-glyph="lock"]');
    expect(tile).not.toBeNull();
    expect(tile!.className).toContain('from-info-subtle');
    const svg = tile!.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('viewBox')).toBe('0 0 32 32');
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(3);
  });

  it('paints the body with a gradient whose id is unique per instance', () => {
    const { container } = render(
      <>
        <NavGlyph glyph="rocket" />
        <NavGlyph glyph="rocket" />
      </>,
    );
    const gradients = Array.from(container.querySelectorAll('linearGradient'));
    expect(gradients).toHaveLength(2);
    expect(gradients[0].id).not.toBe(gradients[1].id);
    const body = container.querySelector('path[fill^="url(#"]')!;
    expect(body.getAttribute('fill')).toBe(`url(#${gradients[0].id})`);
    expect(gradients[0].id).toMatch(/^[a-zA-Z0-9_-]+$/);
  });

  it('falls back to the spark glyph and the accent tone', () => {
    const { container } = render(<NavGlyph />);
    expect(container.querySelector('[data-nav-glyph="spark"]')!.className).toContain('from-accent-subtle');
  });

  it('uses the larger icon token for the mobile rows', () => {
    const { container } = render(<NavGlyph glyph="rocket" size="lg" />);
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('icon-lg');
  });
});
