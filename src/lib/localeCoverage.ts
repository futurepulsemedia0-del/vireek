type Json = Record<string, unknown>;

const files = import.meta.glob<Json>('../locales/**/*.json', { eager: true, import: 'default' });

export const UI_LANGS = ['en', 'es', 'zh', 'hi', 'fr', 'de', 'ar', 'fa', 'ja'] as const;
export type UiLang = (typeof UI_LANGS)[number];

function leafKeys(value: unknown, prefix: string, out: string[]) {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) leafKeys(v, prefix ? `${prefix}.${k}` : k, out);
  } else if (typeof value !== 'string' || value.trim()) out.push(prefix);
}

const PLURAL = /_(zero|one|two|few|many|other)$/;
const isLang = (s: string): s is UiLang => (UI_LANGS as readonly string[]).includes(s);

/** Both layouts exist in the repo: locales/<lang>/<ns>.json and locales/<ns>/<lang>.json. */
function collect(): Record<UiLang, Set<string>> {
  const byLang = Object.fromEntries(UI_LANGS.map((l) => [l, new Set<string>()])) as Record<UiLang, Set<string>>;
  for (const [path, json] of Object.entries(files)) {
    const [a, b] = path.replace(/^.*\/locales\//, '').replace(/\.json$/, '').split('/');
    if (!a || !b) continue;
    const lang = isLang(b) ? b : isLang(a) ? a : null;
    if (!lang) continue;
    const ns = lang === b ? a : b;
    const keys: string[] = [];
    leafKeys(json, '', keys);
    // Plural categories differ per language, so compare the base key.
    for (const k of keys) byLang[lang].add(`${ns}:${k.replace(PLURAL, '')}`);
  }
  return byLang;
}

export function localeCoverage() {
  const keys = collect();
  const source = [...keys.en];
  return UI_LANGS.map((lang) => {
    const missing = source.filter((k) => !keys[lang].has(k)).sort();
    const percent = source.length ? Math.floor(((source.length - missing.length) / source.length) * 100) : 0;
    return { lang, percent, missing };
  });
}
