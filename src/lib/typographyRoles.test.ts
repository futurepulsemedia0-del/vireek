// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');

describe('type roles layer', () => {
  it('is imported directly after sample-type.css in both entry points', () => {
    expect(read('src/main.tsx')).toMatch(/styles\/sample-type\.css';\r?\nimport '\.\/styles\/sample-type-roles\.css';/);
    expect(read('src/one/main.tsx')).toMatch(/styles\/sample-type\.css';\r?\nimport '@\/styles\/sample-type-roles\.css';/);
  });

  it('gives titles the sans stack and leaves Persian, code and accessibility fonts alone', () => {
    const css = read('src/styles/sample-type-roles.css');
    expect(css).toContain("'Vireek Sans', 'Vireek Sans Fallback'");
    for (const part of [':lang(fa)', '.font-mono', '.a11y-dyslexia-font', "[style*='font']"]) expect(css).toContain(part);
  });
});
