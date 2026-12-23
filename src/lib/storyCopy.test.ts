import { describe, expect, it } from 'vitest';
import { CASE_STUDIES } from '@/components/sections/CaseStudies';
import { getStoryCopy } from '@/lib/storyCopy';

describe('story copy honesty', () => {
  // An unknown slug has no PROVENANCE entry, so it must be treated as illustrative.
  const fake = { ...CASE_STUDIES[0], slug: '__unverified' };
  const copy = getStoryCopy([fake]);

  it('never names a person or claims a real customer without permission', () => {
    expect(copy.allVerified).toBe(false);
    for (const text of [copy.person(fake), copy.subtitle(fake), copy.attribution(fake)]) {
      expect(text).not.toContain(fake.name);
    }
    expect(copy.badge(fake)).toBe('Illustrative example');
    expect(copy.pdfNote(fake)).toContain('not a real customer');
    expect(copy.roiHeading).not.toMatch(/customers/i);
    expect(copy.testimonialsHeading).not.toMatch(/saying/i);
  });

  it('does not treat an empty list as verified', () => {
    expect(getStoryCopy([]).allVerified).toBe(false);
  });
});
