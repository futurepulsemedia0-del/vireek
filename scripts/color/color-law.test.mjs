// node --test scripts/color/color-law.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/styles/color-law.css');

const tokens = (selector) => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `missing block: ${selector}`);
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+): (\d+ \d+ \d+);/g)].map((m) => [m[1], m[2].split(' ').map(Number)]));
};
const lum = (rgb) => rgb
  .map((v) => v / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const HOSTS = ':is(.vcc, .vks-mission, .vks-soft, .vks-ledger, .vks-conversation)';
const THEMES = {
  light: [`html:root:root ${HOSTS}`, [0, 0, 0]],
  dark: [`html:root:root ${HOSTS}[data-theme="dark"]`, [255, 255, 255]],
};

for (const [name, [selector, ink]] of Object.entries(THEMES)) {
  test(`${name}: text, links and accent are pure ink`, () => {
    const t = tokens(selector);
    for (const key of ['text-primary', 'accent-text', 'cta-text', 'info-text', 'accent-fill']) assert.deepEqual(t[key], ink, key);
  });
  test(`${name}: contrast`, () => {
    const t = tokens(selector);
    for (const surface of ['bg-primary', 'bg-secondary', 'bg-tertiary', 'surface-overlay']) {
      for (const text of ['text-primary', 'text-secondary', 'text-muted', 'text-placeholder']) {
        assert.ok(ratio(t[text], t[surface]) >= 4.5, `${text} on ${surface}`);
      }
      for (const graphic of ['accent-graphic', 'border-strong', 'focus-ring']) {
        assert.ok(ratio(t[graphic], t[surface]) >= 3, `${graphic} on ${surface}: ${ratio(t[graphic], t[surface]).toFixed(2)}`);
      }
    }
    assert.ok(ratio(t['on-accent'], t['accent-fill']) >= 4.5);
    assert.ok(ratio(t['on-accent'], t['accent-hover']) >= 4.5);
  });
}

test('the law is loaded after every other theme layer', () => {
  const main = read('src/main.tsx');
  const at = main.indexOf("import './styles/color-law.css'");
  assert.ok(at > main.indexOf("import './styles/editorial-warm.css'"));
  assert.ok(at > main.indexOf("import './styles/a11y.css'"));
});
