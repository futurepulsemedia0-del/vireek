import { describe, expect, it } from 'vitest';

const files = import.meta.glob<{ tryMenu?: Record<string, string> }>('/src/locales/*/common.json', { eager: true, import: 'default' });

describe('tryMenu translations', () => {
  it('exist in every language, with the brand name on the button', () => {
    expect(Object.keys(files)).toHaveLength(9);
    for (const [path, dict] of Object.entries(files)) {
      for (const key of ['button', 'signup', 'demo']) expect(dict.tryMenu?.[key], `${path}: tryMenu.${key}`).toBeTruthy();
      expect(dict.tryMenu?.button).toContain('Vireek');
    }
  });
});
