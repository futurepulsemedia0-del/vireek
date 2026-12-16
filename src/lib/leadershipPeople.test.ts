import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { LEADERSHIP_PEOPLE, initialsOf, peopleByGroup } from './leadershipPeople';
import { FOUNDER_FAQ, FOUNDER_SECTIONS } from './founderProfile';
import { FOUNDER_NAME, FOUNDER_TITLE } from './founder';

const publicFile = (p: string) => path.resolve(__dirname, '../../public', `.${p}`);

describe('leadership registry', () => {
  it('has unique slugs and internal profile links', () => {
    const slugs = LEADERSHIP_PEOPLE.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const p of LEADERSHIP_PEOPLE) expect(p.profileHref.startsWith('/')).toBe(true);
  });

  it('lists the founder with a real name (never the placeholder title)', () => {
    const [founder] = peopleByGroup('founder');
    expect(founder.name).toBe(FOUNDER_NAME);
    expect(founder.name.trim()).not.toBe(FOUNDER_TITLE);
    expect(founder.profileHref).toBe('/founder');
  });

  it('points every portrait at a file that exists in /public', () => {
    for (const p of LEADERSHIP_PEOPLE) {
      if (p.photo) expect(existsSync(publicFile(p.photo.src))).toBe(true);
    }
  });

  it('builds initials', () => {
    expect(initialsOf('Ali Sina Moradi')).toBe('AS');
    expect(initialsOf('')).toBe('?');
  });
});

describe('founder profile content', () => {
  it('has unique in-page section ids', () => {
    const ids = FOUNDER_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('has non-empty FAQ entries', () => {
    expect(FOUNDER_FAQ.length).toBeGreaterThan(0);
    for (const f of FOUNDER_FAQ) {
      expect(f.q.trim()).not.toBe('');
      expect(f.a.trim()).not.toBe('');
    }
  });
});
