import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HomeStatement } from './HomeStatement';

const css = readFileSync('src/components/home/homeStatement.css', 'utf8');

describe('HomeStatement', () => {
  it('renders the statement without adding a second h1', () => {
    const { container } = render(<HomeStatement />);
    expect(screen.getByText(/answers your calls/i).tagName).toBe('STRONG');
    expect(container.querySelector('h1')).toBeNull();
  });

  it('fades with opacity only and respects reduced motion', () => {
    expect(css).toContain('vk-statement-in 1.4s');
    expect(css).not.toContain('transform');
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*{\s*\.vk-statement-text { animation: none; }/);
  });
});
