import { describe, expect, it } from 'vitest';
import { INFO_PAGES } from './infoPages';

describe('INFO_PAGES', () => {
  it('has unique paths and complete content', () => {
    expect(new Set(INFO_PAGES.map((p) => p.path)).size).toBe(INFO_PAGES.length);
    for (const p of INFO_PAGES) expect(p.sections.length).toBeGreaterThanOrEqual(3);
  });
});
