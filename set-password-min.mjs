// One-off: updates the three password-length strings in every dashboard.json from 8 to 15.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const KEY = /("(?:subtitle|length|passwordShort)"\s*:\s*")((?:[^"\\]|\\.)*)(")/g;
const MENTIONS_PASSWORD_MIN = /(?<![0-9۰-۹٠-٩])(8|۸|٨|८|８)(?![0-9۰-۹٠-٩])/;
const FIFTEEN = { 8: '15', '۸': '۱۵', '٨': '١٥', '८': '१५', '８': '１５' };

for (const lang of readdirSync('src/locales', { withFileTypes: true }).filter((d) => d.isDirectory())) {
  const file = `src/locales/${lang.name}/dashboard.json`;
  let source;
  try { source = readFileSync(file, 'utf8'); } catch { continue; }
  let changed = 0;
  const next = source.replace(KEY, (all, head, value, tail) => {
    if (!MENTIONS_PASSWORD_MIN.test(value)) return all;
    changed += 1;
    return head + value.replace(MENTIONS_PASSWORD_MIN, (d) => FIFTEEN[d]) + tail;
  });
  JSON.parse(next);
  writeFileSync(file, next);
  console.log(`${file}: ${changed} string(s)`);
}
