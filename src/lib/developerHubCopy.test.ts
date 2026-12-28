import { describe, expect, it } from 'vitest';
import { developerHubCopy } from './developerHubCopy';

describe('developerHubCopy', () => {
  it.each(['ar', 'de', 'es', 'fa', 'fr', 'hi', 'ja', 'zh'])('%s has every key', (lang) => {
    const copy = developerHubCopy(lang);
    expect(Object.keys(copy)).toEqual(Object.keys(developerHubCopy('en')));
    expect(Object.values(copy).every(Boolean)).toBe(true);
    expect(copy.st_dead).not.toBe('Failed');
  });
});
