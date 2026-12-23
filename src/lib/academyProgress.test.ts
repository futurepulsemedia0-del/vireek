import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LESSON_GUIDES } from './academyGuide';
import { LESSON_IDS, firstIncompleteLesson, hasPlayableVideo, knownLessonIds, nextLessonAfter } from './academyProgress';

describe('academy helpers', () => {
  it('only frames real https embeds from known hosts', () => {
    expect(hasPlayableVideo('https://www.youtube.com/embed/abc123')).toBe(true);
    expect(hasPlayableVideo('https://www.youtube.com/embed/REPLACE_ME_WELCOME')).toBe(false);
    expect(hasPlayableVideo('http://www.youtube.com/embed/abc123')).toBe(false);
    expect(hasPlayableVideo('https://evil.example/embed/abc123')).toBe(false);
    expect(hasPlayableVideo('not a url')).toBe(false);
  });

  it('ignores unknown ids and walks the curriculum in order', () => {
    expect([...knownLessonIds(['welcome', 'junk'])]).toEqual(['welcome']);
    expect(firstIncompleteLesson(new Set(['welcome'])).id).toBe('business-profile');
    expect(firstIncompleteLesson(new Set(LESSON_IDS)).id).toBe('welcome');
    expect(nextLessonAfter(LESSON_IDS[LESSON_IDS.length - 1])).toBeUndefined();
  });

  it('has written steps for every lesson', () => {
    expect(Object.keys(LESSON_GUIDES).sort()).toEqual([...LESSON_IDS].sort());
  });

  it('matches the lesson list enforced by the database', () => {
    const sql = readFileSync('supabase/migrations/20290413000000_academy_badge_server_catalog.sql', 'utf8');
    const array = /SELECT ARRAY\[([\s\S]*?)\]/.exec(sql)?.[1] ?? '';
    expect([...array.matchAll(/'([^']+)'/g)].map((match) => match[1])).toEqual([...LESSON_IDS]);
  });
});
