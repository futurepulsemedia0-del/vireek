// Moves side tables of contents into <SectionBar> and centres the article.
//   node scripts/design/center-articles.mjs            check only, writes nothing
//   node scripts/design/center-articles.mjs --write    apply
//   node scripts/design/center-articles.mjs --guide    print the manual steps (Persian)
// A file is written only when every one of its steps matches exactly; otherwise it is left as it is.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const mode = process.argv.includes('--write') ? 'write' : process.argv.includes('--guide') ? 'guide' : 'check';
const IMPORT = "import { SectionBar } from '@/components/reading/SectionBar';";
class Skip extends Error {}
const need = (ok, why) => { if (!ok) throw new Skip(why); };
const indent = (l) => l.length - l.trimStart().length;

/** Editor over the lines of one file that records every step for the manual guide. */
function editor(src) {
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  let L = src.split(eol);
  const steps = [];
  const text = () => L.join('\n');
  const count = (s) => text().split(s).length - 1;
  const one = (s) => {
    need(count(s) === 1, `«${s}» باید دقیقاً یک بار باشد، ${count(s)} بار است`);
    return L.findIndex((l) => l.includes(s));
  };
  const next = (from, test, what) => {
    const i = L.findIndex((l, n) => n >= from && test(l));
    need(i >= 0, `پایان بلوک پیدا نشد: ${what}`);
    return i;
  };
  const splice = (a, b, lines, how) => {
    steps.push({ ...how, old: L.slice(a, b + 1), lines });
    L.splice(a, b - a + 1, ...lines);
  };
  return {
    steps, count, one, next, splice,
    line: (i) => L[i],
    result: () => L.join(eol),
  };
}

function replaceLine(e, find, lines, note) {
  const i = e.one(find);
  e.splice(i, i, lines.map((l) => ' '.repeat(l ? indent(e.line(i)) : 0) + l), { kind: 'line', find, note });
}

/** Drops the named hooks from the react import and adds the SectionBar import below it. */
function fixImports(e, { hooks = [], chevron = false } = {}) {
  const i = e.one("} from 'react';");
  const line = e.line(i);
  const m = line.match(/^import \{(.*)\} from 'react';$/);
  need(m, 'خط import از react به شکل مورد انتظار نیست');
  const names = m[1].split(',').map((s) => s.trim()).filter(Boolean).filter((n) => !(hooks.includes(n) && e.count(n) === 1));
  e.splice(i, i, [...(names.length ? [`import { ${names.join(', ')} } from 'react';`] : []), IMPORT], { kind: 'line', find: "} from 'react';", note: 'import' });
  if (chevron && e.count('ChevronDown') === 1) {
    const c = e.one('ChevronDown');
    const only = /^import \{\s*ChevronDown\s*\} from 'lucide-react';$/.test(e.line(c));
    const fixed = e.line(c).replace(/\bChevronDown,\s*|,\s*ChevronDown\b/, '');
    need(only || fixed !== e.line(c), 'نتوانستم ChevronDown را از import حذف کنم');
    e.splice(c, c, only ? [] : [fixed], { kind: 'line', find: 'ChevronDown', note: 'آیکون بی‌استفاده' });
  }
}

function legalSection(e) {
  const grid = e.one('lg:grid-cols-[16rem');
  const open = e.line(grid - 1);
  need(open.trim() === '<div className="mx-auto max-w-7xl px-6">', 'خط قبل از grid عوض شده است');
  const mob = e.one('mb-8 lg:hidden');
  const mobEnd = e.next(mob + 1, (l) => l === `${' '.repeat(indent(e.line(mob)))}</div>`, 'فهرست موبایل');
  const content = e.line(e.next(grid, (l) => /^\s*<div className="(min-w-0 )?max-w-3xl">$/.test(l), 'ستون متن'));
  const p = ' '.repeat(indent(open));
  e.splice(grid - 1, mobEnd, [
    `${p}<SectionBar sections={SECTIONS} />`,
    open,
    `${p}  <div className="vk-reading">`,
    content.replace(/max-w-3xl/, 'min-w-0'),
  ], { kind: 'range', find: 'lg:grid-cols-[16rem', from: 'خط بالای این خط', to: 'آخرین </div> فهرست موبایل، یعنی بلوک mb-8 lg:hidden' });

  const obs = e.one('new IntersectionObserver(');
  let a = obs;
  while (a > 0 && e.line(a).trim() !== 'useEffect(() => {') a -= 1;
  const b = e.next(obs, (l) => l.trim() === '}, []);', 'useEffect');
  e.splice(a, b, [], { kind: 'range', find: 'new IntersectionObserver(', from: 'خط useEffect(() => { درست بالای آن', to: 'اولین }, []); بعد از آن' });
  replaceLine(e, 'const [activeId, setActiveId]', [], 'state');
  replaceLine(e, 'const [mobileTocOpen, setMobileTocOpen]', [], 'state');
  fixImports(e, { hooks: ['useEffect', 'useState'], chevron: true });
}

function legalDocument(e) {
  const a = e.one('const [activeId, setActiveId]');
  const ret = e.next(a, (l) => l === '  return (', 'return');
  e.splice(a, ret - 1, [], { kind: 'range', find: 'const [activeId, setActiveId]', from: 'همین خط', to: 'خط قبل از «return (» (state، useEffect و const toc)' });
  const grid = e.one('lg:grid-cols-[16rem');
  const body = e.next(grid, (l) => l.trim() === '{doc.sections.map((s, i) => (', 'متن سند');
  const p = ' '.repeat(indent(e.line(grid)));
  e.splice(grid, body - 1, [
    `${p}<SectionBar sections={doc.sections} />`,
    `${p}<div className="vk-reading">`,
    `${p}  <div className="min-w-0">`,
  ], { kind: 'range', find: 'lg:grid-cols-[16rem', from: 'همین خط', to: 'خط قبل از «{doc.sections.map((s, i) => (»' });
  replaceLine(e, '<header className="mb-12 max-w-3xl">', ['<header className="vk-reading mb-12">'], 'وسط‌چین کردن عنوان');
  fixImports(e, { hooks: ['useEffect', 'useState'], chevron: true });
}

function blog(e) {
  replaceLine(e, 'lg:grid-cols-[minmax(0,1fr)_16rem]', [
    '<SectionBar sections={tocFor(post).map((t) => ({ id: t.id, title: t.text, level: t.level }))} />',
    '<div className="vk-reading px-6 py-12">',
  ], 'grid دوستونه');
  replaceLine(e, '<TableOfContentsMobile post={post} />', [], 'فهرست موبایل قدیمی');
  replaceLine(e, '<aside className="hidden lg:col-start-2', [], 'ستون کناری');
  const a = e.one('function TableOfContentsMobile(');
  const d = e.one('function TableOfContentsDesktop(');
  const end = e.next(d, (l) => l === '}', 'TableOfContentsDesktop');
  e.splice(a, end, [], { kind: 'range', find: 'function TableOfContentsMobile(', from: 'همین خط', to: 'آکولاد پایانی تابع TableOfContentsDesktop' });
  replaceLine(e, 'TableOfContents, useScrollDepth', [
    "import { AuthorCard, FaqAccordion, ShareBar, SourcesList, useScrollDepth } from '@/components/blog/ArticleChrome';",
    IMPORT,
  ], 'import');
}

function help(e) {
  replaceLine(e, 'lg:grid-cols-[minmax(0,1fr)_18rem]', ['<div className="vk-reading space-y-10">'], 'مقاله وسط، مقاله‌های همان دسته زیر آن');
}

function docsLayout(e) {
  const grid = e.one('mx-auto grid max-w-[88rem]');
  const child = e.one('<div className="min-w-0">{children}</div>');
  const side = e.one('aria-label="On this page"');
  const end = e.next(side, (l) => l === '  );', 'DocsLayout');
  e.splice(grid, end - 1, [
    '    <div className="px-6 pb-10">',
    '      <SectionBar sections={toc.map((t) => ({ id: t.id, title: t.label }))} />',
    '      <div className="vk-reading vk-reading--wide">',
    '        <nav aria-label="Developer docs" className="mb-8">',
    '          <ul className="flex flex-wrap gap-2 text-sm">',
    '            {DOCS_PAGES.map((p) => (',
    '              <li key={p.path}>',
    '                <Link',
    '                  to={p.path}',
    "                  aria-current={pathname === p.path ? 'page' : undefined}",
    "                  className={`focus-ring block rounded-full border px-4 py-2 ${pathname === p.path ? 'border-border-strong font-semibold text-text-primary' : 'border-border text-text-secondary hover:text-text-primary'}`}",
    '                >',
    '                  {p.title}',
    '                </Link>',
    '              </li>',
    '            ))}',
    '          </ul>',
    '        </nav>',
    '        <div className="min-w-0">{children}</div>',
    '      </div>',
    '    </div>',
  ], { kind: 'range', find: 'mx-auto grid max-w-[88rem]', from: 'همین خط', to: 'خط قبل از «);» پایان DocsLayout' });
  need(child > grid, 'ساختار DocsLayout عوض شده است');
  const i = e.one("from 'react-router-dom';");
  e.splice(i, i, [e.line(i), IMPORT], { kind: 'line', find: "from 'react-router-dom';", note: 'import' });
}

function developerDocs(e) {
  const grid = e.one('lg:grid-cols-4');
  const col = e.one('min-w-0 lg:col-span-3');
  const p = ' '.repeat(indent(e.line(grid)));
  e.splice(grid, col, [
    `${p}<div className="px-6 py-10">`,
    `${p}  <SectionBar sections={NAV.map(([id, title]) => ({ id, title }))} />`,
    `${p}  <div className="vk-reading vk-reading--wide">`,
  ], { kind: 'range', find: 'lg:grid-cols-4', from: 'همین خط', to: 'خط <div className="min-w-0 lg:col-span-3">' });
  const i = e.one("from '@/components/Header';");
  e.splice(i, i, [e.line(i), IMPORT], { kind: 'line', find: "from '@/components/Header';", note: 'import' });
}

function deepContent(e) {
  const grid = e.one('lg:grid-cols-[16rem_minmax(0,1fr)]');
  const body = e.one('min-w-0 space-y-16');
  const p = ' '.repeat(indent(e.line(grid)));
  e.splice(grid, body, [
    `${p}<SectionBar`,
    `${p}  label={data.title}`,
    `${p}  sections={[`,
    `${p}    ...data.sections.map((s) => ({ id: anchor(s.id), title: s.title })),`,
    `${p}    ...(faqs.length > 0 ? [{ id: anchor('faq'), title: 'Common questions' }] : []),`,
    `${p}  ]}`,
    `${p}/>`,
    `${p}<div className="vk-reading mt-14">`,
    `${p}  {data.related && data.related.length > 0 && (`,
    `${p}    <ul aria-label="Related" className="mb-10 flex flex-wrap gap-x-5 gap-y-1">`,
    `${p}      {data.related.map((r) => (`,
    `${p}        <li key={r.href}>`,
    `${p}          <Link to={r.href} className="focus-ring block rounded py-1 text-sm text-accent hover:underline">{r.label}</Link>`,
    `${p}        </li>`,
    `${p}      ))}`,
    `${p}    </ul>`,
    `${p}  )}`,
    `${p}  <div className="min-w-0 space-y-16">`,
  ], { kind: 'range', find: 'lg:grid-cols-[16rem_minmax(0,1fr)]', from: 'همین خط', to: 'خط <div className="min-w-0 space-y-16">' });
  const i = e.one("from 'react-router-dom';");
  e.splice(i, i, [e.line(i), IMPORT], { kind: 'line', find: "from 'react-router-dom';", note: 'import' });
}

function accessibility(e) {
  const nav = e.one('aria-label="On this page"') - 1;
  const end = e.next(nav, (l) => l.trim() === '</nav>', 'nav');
  const p = ' '.repeat(indent(e.line(nav)));
  e.splice(nav, end, [`${p}<SectionBar sections={SECTIONS} />`], { kind: 'range', find: 'aria-label="On this page"', from: 'خط <nav بالای آن', to: 'اولین </nav> بعد از آن' });
  const i = e.one("from 'react-router-dom';");
  e.splice(i, i, [e.line(i), IMPORT], { kind: 'line', find: "from 'react-router-dom';", note: 'import' });
}

function whitepaper(e) {
  const nav = e.one('aria-label="Whitepaper contents"');
  const end = e.next(nav, (l) => l.trim() === '</nav>', 'nav');
  const p = ' '.repeat(indent(e.line(nav)));
  const wrap = e.line(nav - 1);
  need(wrap.includes('lg:grid-cols-[15rem_1fr]'), 'خط grid عوض شده است');
  e.splice(nav - 1, end, [
    `${' '.repeat(indent(wrap))}<div className="vk-reading px-6 py-12 sm:py-16">`,
    `${p}<SectionBar label="Whitepaper contents" sections={SECTIONS} />`,
  ], { kind: 'range', find: 'aria-label="Whitepaper contents"', from: 'خط grid بالای آن', to: 'اولین </nav> بعد از آن' });
  for (const name of ['function useActiveSection(', 'function jumpTo(']) {
    const a = e.one(name);
    const b = e.next(a, (l) => l === '}', name);
    e.splice(a, b, [], { kind: 'range', find: name, from: 'همین خط', to: 'اولین } که در ابتدای خط است' });
  }
  replaceLine(e, 'useActiveSection(SECTION_IDS)', [], 'state بی‌استفاده');
  if (e.count('SECTION_IDS') === 1) replaceLine(e, 'SECTION_IDS', [], 'ثابت بی‌استفاده');
  fixImports(e, { hooks: ['useEffect', 'useCallback', 'type MouseEvent'] });
}

const S = (n) => [`src/components/sections/${n}Content.tsx`, legalSection];
const TARGETS = [
  ...['Terms', 'Privacy', 'CookiePolicy', 'AcceptableUse', 'RefundPolicy', 'SmsTerms', 'Sla', 'Msa', 'Dpa', 'GdprDpa', 'Ccpa', 'Dmca', 'TrademarkPolicy', 'AiDisclosure', 'ResponsibleAi', 'VulnerabilityDisclosure'].map(S),
  ['src/components/legal/LegalDocument.tsx', legalDocument],
  ['src/pages/BlogArticlePage.tsx', blog],
  ['src/pages/HelpArticlePage.tsx', help],
  ['src/components/developers/DocsChrome.tsx', docsLayout],
  ['src/pages/DeveloperDocsPage.tsx', developerDocs],
  ['src/components/marketing/DeepContent.tsx', deepContent],
  ['src/components/sections/AccessibilityStatementContent.tsx', accessibility],
  ['src/pages/SecurityWhitepaperPage.tsx', whitepaper],
];

const block = (lines) => '```tsx\n' + lines.join('\n') + '\n```';
const guide = [];
let failed = 0;
let n = 0;
for (const [file, transform] of TARGETS) {
  try {
    need(existsSync(file), 'فایل پیدا نشد');
    const src = readFileSync(file, 'utf8');
    if (src.includes(IMPORT) || src.includes("import '@/styles/reading-layout.css';")) { console.error(`قبلاً انجام شده: ${file}`); continue; }
    const e = editor(src);
    // Help only needs the stylesheet, which SectionBar normally brings in.
    if (file.endsWith('HelpArticlePage.tsx')) {
      transform(e);
      const i = e.one("from '@/components/Header';");
      e.splice(i, i, [e.line(i), "import '@/styles/reading-layout.css';"], { kind: 'line', find: "from '@/components/Header';", note: 'import استایل' });
    } else transform(e);
    if (mode === 'write') writeFileSync(file, e.result());
    if (mode === 'guide') {
      guide.push(`\n## ${++n}. \`${file}\`\n\nمرحله‌ها را به همین ترتیب انجام دهید.`);
      e.steps.forEach((s, k) => {
        const head = `\n### مرحلهٔ ${k + 1}\n\nCtrl+F کنید:\n\n${block([s.find])}\n`;
        const what = s.kind === 'line'
          ? `این خط را:\n\n${block(s.old)}\n\n${s.lines.length ? `**جایگزین کنید با:**\n\n${block(s.lines)}` : '**کامل حذف کنید.**'}`
          : `**انتخاب از:** ${s.from}\n**تا (خود این هم داخل انتخاب است):** ${s.to}\n\nخط اول انتخاب:\n\n${block(s.old.slice(0, 2))}\n\nخط‌های آخر انتخاب:\n\n${block(s.old.slice(-3))}\n\n(در ZIP این بلوک ${s.old.length} خط است.)\n\n${s.lines.length ? `**کل انتخاب را جایگزین کنید با:**\n\n${block(s.lines)}` : '**کل انتخاب را حذف کنید.**'}`;
        guide.push(head + what);
      });
    } else console.log(`${mode === 'write' ? 'نوشته شد' : 'آماده'}: ${file}`);
  } catch (err) {
    if (!(err instanceof Skip)) throw err;
    failed += 1;
    console.error(`دست‌نخورده ماند: ${file} — ${err.message}`);
  }
}
if (mode === 'guide') console.log(`# راهنمای ویرایش دستی: مقالهٔ وسط‌چین و نوار فهرست\n\nعبارت Ctrl+F باید در فایل شما فقط یک نتیجه بدهد. اگر بیشتر یا هیچ بود، آن فایل را تغییر ندهید و همان قسمت را برایم بفرستید.\nهر خطی که در این راهنما نیامده بدون تغییر می‌ماند.\n${guide.join('\n')}`);
process.exitCode = failed ? 1 : 0;
