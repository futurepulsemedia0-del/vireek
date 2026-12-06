// node --test scripts/claims-gate/src-claims.test.mjs   (npm run test:scripts:claims-src)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findOccurrences, lex, parseMarker, reasonProblem } from './src-terms.mjs';
import { evaluateDetections } from './register.mjs';
import {
  BASELINE, REGISTER, SKIP, compareToBaseline, countsOf, main, renderBaseline, scanFiles, totalOf, validateBaseline, walk,
} from './check-src-claims.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFileSync(path.join(HERE, 'fixtures', 'src-claims', `${name}.tsx.txt`), 'utf8');
const NOW = new Date('2026-12-06T00:00:00Z');
const ids = (text) => findOccurrences(text).occurrences.map((o) => o.id);
const tokens = (text) => findOccurrences(text).occurrences.map((o) => o.token);

// ------------------------------------------------------------------------------------------------ detection
test('flags compliance, uptime and security wording in strings, templates and JSX text', () => {
  const found = findOccurrences(fixture('unvouched')).occurrences;
  assert.deepEqual(found.map((o) => o.id).sort(), [
    'cert.certified', 'cert.soc', 'reg.hipaa', 'sec.e2ee', 'sec.grade', 'sec.pentest', 'uptime.nines', 'uptime.word',
  ]);
  assert.equal(found.every((o) => o.marker === null), true);
  const byId = Object.fromEntries(found.map((o) => [o.id, o]));
  assert.equal(byId['cert.soc'].token, 'soc 2 type ii');
  assert.equal(byId['cert.soc'].line, 2);
  assert.equal(byId['sec.grade'].line, 10); // JSX text
});

test('identifiers, comments, regexes, lower-case enum values, URLs and CSS are never claims', () => {
  assert.deepEqual(findOccurrences(fixture('not-copy')).occurrences, []);
});

test('apostrophes in JSX text do not hide the claim', () => {
  assert.deepEqual(tokens(fixture('apostrophe')), ['soc 2']);
});

test('multi-line JSX text and template literals report the right line and keep the whole sentence as context', () => {
  const found = findOccurrences(fixture('multiline')).occurrences;
  const aud = found.find((o) => o.id === 'cert.audited');
  assert.ok(aud, 'independently audited (wrapped over two lines) is found');
  assert.match(aud.context, /independently audited and our uptime is 99\.95%/);
  const soc = found.find((o) => o.id === 'cert.soc');
  assert.equal(soc.line, 14); // second line of the template literal
  const pci = found.find((o) => o.id === 'reg.pci');
  assert.equal(pci.line, 15); // inside ${ ... } nested template
  assert.ok(found.some((o) => o.id === 'uptime.nines' && o.token === '99.95%'));
});

test('lexer survives regex literals with quotes, nested templates and unterminated strings', () => {
  const src = "const r = /['\"]/g;\nconst t = `a ${`b ${'HIPAA'}`} c`;\nconst bad = 'oops\nconst ok = 'PCI';";
  assert.deepEqual(tokens(src).sort(), ['hipaa', 'pci']);
  assert.equal(lex(src).comments.length, 0);
});

// ------------------------------------------------------------------------------------------------ markers
test('claim-ok: trailing, standalone-above and JSX comment markers vouch; short reasons do not', () => {
  const r = findOccurrences(fixture('marked'));
  const by = (line) => r.occurrences.filter((o) => o.line === line);
  assert.match(by(1)[0].marker, /negative statement/);
  assert.match(by(3)[0].marker, /customer's own HIPAA duty/);
  assert.match(by(7)[0].marker, /technician licence field/);
  assert.equal(by(8)[0].marker, null, 'a marker two lines up does not reach the next element');
  assert.equal(by(11)[0].marker, null, 'reason "ok" is too short, so the marker covers nothing');
  assert.equal(by(12)[0].marker, null);
  assert.equal(r.invalidMarkers.length, 1);
  assert.equal(r.invalidMarkers[0].line, 11);
});

test('a trailing marker covers only its own line, never the line below', () => {
  const t = "const a = 'SOC 2 here'; // claim-ok: tested negative wording here\nconst b = 'HIPAA here';";
  const o = findOccurrences(t).occurrences;
  assert.equal(o.find((x) => x.id === 'cert.soc').marker !== null, true);
  assert.equal(o.find((x) => x.id === 'reg.hipaa').marker, null);
});

test('a "claim-ok" inside a string is not a marker', () => {
  const o = findOccurrences("const a = 'SOC 2 claim-ok: this is just text in a string';").occurrences;
  assert.equal(o[0].marker, null);
});

test('marker parsing and reason rules', () => {
  assert.equal(parseMarker(' claim-ok: counts as a negative statement ').reason, 'counts as a negative statement');
  assert.equal(parseMarker(' no marker here '), null);
  assert.ok(reasonProblem('cert.soc2'));
  assert.ok(reasonProblem('ok ok'));
  assert.equal(reasonProblem('negative statement about SOC 2'), null);
});

// ------------------------------------------------------------------------------------------------ register mapping
const entry = (over = {}, ev = {}) => ({
  id: 'cert.soc2-type2',
  claim: 'SOC 2 Type II',
  evidence: { type: 'report', url: 'https://example.com/soc2.pdf', owner: 'Compliance owner', issuedAt: '2026-09-01', expiresAt: '2027-03-01', ...ev },
  ...over,
});
const reg = (claims = [], exemptions) => ({ version: 1, claims, ...(exemptions ? { exemptions } : {}) });
const evalFixture = (register, name = 'unvouched', now = NOW) => {
  const { detections } = scanFiles(['src/x.tsx'], () => fixture(name));
  return evaluateDetections(detections, register, now);
};

test('an empty register leaves every occurrence unresolved', () => {
  const r = evalFixture(reg());
  assert.equal(r.violations.length, 8);
  assert.equal(r.violations.every((v) => v.code === 'unmapped'), true);
});

test('a current register entry maps the wording it contains, and only that wording', () => {
  const r = evalFixture(reg([entry()]));
  assert.deepEqual(r.covered.map((c) => c.pattern), ['cert.soc']);
  assert.equal(r.violations.length, 7);
});

test('an expired entry does not vouch (boundary: expiresAt 00:00 UTC)', () => {
  const r = evalFixture(reg([entry({}, { expiresAt: '2026-12-06' })]));
  const v = r.violations.find((x) => x.pattern === 'cert.soc');
  assert.equal(v.code, 'expired');
  const ok = evalFixture(reg([entry({}, { expiresAt: '2026-12-07' })]));
  assert.equal(ok.covered.length, 1);
});

test('an entry with incomplete evidence does not vouch', () => {
  const r = evalFixture(reg([entry({}, { url: 'http://insecure.example', owner: '' })]));
  assert.equal(r.violations.find((x) => x.pattern === 'cert.soc').code, 'incomplete-evidence');
});

test('an entry for another file does not cover this one; a reworded claim is not covered by the old entry', () => {
  assert.equal(evalFixture(reg([entry({ file: 'src/other.tsx' })])).covered.length, 0);
  assert.equal(evalFixture(reg([entry({ claim: 'SOC 1 Type II', id: 'cert.soc1' })])).covered.length, 0);
});

test('an exemption covers a term and is reported as exempt', () => {
  const r = evalFixture(reg([], [{ id: 'ex.cert', match: ['All technicians are certified'], reason: 'Describes technician trade licences, not Vireek.', owner: 'Compliance owner' }]));
  assert.deepEqual(r.exempt.map((e) => e.pattern), ['cert.certified']);
});

// ------------------------------------------------------------------------------------------------ ratchet
test('ratchet: growth, new file, and slack are told apart', () => {
  const base = { 'src/a.tsx': { 'cert.soc': 2 }, 'src/b.tsx': { 'reg.pci': 1 } };
  const same = compareToBaseline({ 'src/a.tsx': { 'cert.soc': 2 }, 'src/b.tsx': { 'reg.pci': 1 } }, base);
  assert.deepEqual([same.grown, same.slack], [[], []]);
  const cur = { 'src/a.tsx': { 'cert.soc': 3 }, 'src/c.tsx': { 'reg.hipaa': 1 } };
  const r = compareToBaseline(cur, base);
  assert.deepEqual(r.grown.map((g) => `${g.file}|${g.id}|${g.was}->${g.now}`), ['src/a.tsx|cert.soc|2->3', 'src/c.tsx|reg.hipaa|0->1']);
  assert.deepEqual(r.slack.map((g) => `${g.file}|${g.id}`), ['src/b.tsx|reg.pci']);
});

test('a term moving to another term id in the same file counts as growth, not as a trade', () => {
  const r = compareToBaseline({ 'src/a.tsx': { 'reg.hipaa': 1 } }, { 'src/a.tsx': { 'cert.soc': 1 } });
  assert.equal(r.grown.length, 1);
  assert.equal(r.slack.length, 1);
});

test('baseline rendering is deterministic and validates', () => {
  const counts = { 'src/z.tsx': { 'sec.pentest': 1 }, 'src/a.tsx': { 'cert.soc': 2, 'reg.pci': 1 } };
  const text = renderBaseline('warn', counts);
  assert.equal(text, renderBaseline('warn', JSON.parse(JSON.stringify(counts))));
  const parsed = JSON.parse(text);
  assert.equal(parsed.total, 4);
  assert.deepEqual(Object.keys(parsed.files), ['src/a.tsx', 'src/z.tsx']);
  assert.deepEqual(validateBaseline(parsed), []);
  assert.ok(validateBaseline({ version: 1, mode: 'loud', files: {} }).length);
  assert.ok(validateBaseline({ version: 1, mode: 'warn', files: { 'x.ts': { 'nope.id': 1 } } }).length);
  assert.equal(totalOf(countsOf([{ file: 'a', pattern: 'x' }, { file: 'a', pattern: 'x' }])), 2);
});

// ------------------------------------------------------------------------------------------------ scope
test('scope: tests, stories, d.ts, test-support dirs and the wording registry are skipped', () => {
  const skipped = ['src/a/B.test.tsx', 'src/a/B.spec.ts', 'src/a/B.stories.tsx', 'src/types.d.ts', 'src/test/helpers.ts', 'src/lib/__fixtures__/x.ts', 'src/lib/trust/claims.ts', 'src/lib/__tests__/y.ts'];
  for (const f of skipped) assert.equal(SKIP.some((r) => r.test(f)), true, f);
  for (const f of ['src/pages/TrustCenterPage.tsx', 'src/lib/brandFacts.ts', 'src/lib/trust/evidence.ts']) assert.equal(SKIP.some((r) => r.test(f)), false, f);
});

// ------------------------------------------------------------------------------------------------ CLI (temp repo)
function tmpRepo(files, { register = reg(), baseline } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'claims-src-'));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  writeFileSync(path.join(root, REGISTER), JSON.stringify(register));
  if (baseline !== undefined) {
    mkdirSync(path.dirname(path.join(root, BASELINE)), { recursive: true });
    writeFileSync(path.join(root, BASELINE), typeof baseline === 'string' ? baseline : JSON.stringify(baseline));
  }
  return root;
}
async function run(root, args = []) {
  const keep = { log: console.log, warn: console.warn, error: console.error };
  const lines = [];
  console.log = console.warn = console.error = (...a) => lines.push(a.join(' '));
  try { return { code: await main(args, root), out: lines.join('\n') }; } finally { Object.assign(console, keep); }
}
const baselineOf = (mode, files) => ({ version: 1, mode, files });
const SRC = { 'src/pages/Trust.tsx': "export const a = 'SOC 2 Type II';\nexport const b = 'HIPAA ready';\n", 'src/pages/Trust.test.tsx': "expect('SOC 2').toBe('SOC 2');" };

test('CLI: first run without a baseline is a tool error that says how to create it', async () => {
  const root = tmpRepo(SRC);
  try {
    const r = await run(root);
    assert.equal(r.code, 2);
    assert.match(r.out, /--write-baseline/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: --write-baseline records unresolved counts (tests excluded) and keeps warn mode', async () => {
  const root = tmpRepo(SRC);
  try {
    assert.equal((await run(root, ['--write-baseline'])).code, 0);
    const b = JSON.parse(readFileSync(path.join(root, BASELINE), 'utf8'));
    assert.deepEqual(b.files, { 'src/pages/Trust.tsx': { 'cert.soc': 1, 'reg.hipaa': 1 } });
    assert.equal(b.mode, 'warn');
    assert.equal((await run(root, ['--mode', 'enforce'])).code, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: warn mode reports a new claim but exits 0; enforce mode exits 1', async () => {
  const base = baselineOf('warn', { 'src/pages/Trust.tsx': { 'cert.soc': 1, 'reg.hipaa': 1 } });
  const root = tmpRepo({ ...SRC, 'src/pages/New.tsx': "export const n = 'Penetration tested yearly';" }, { baseline: base });
  try {
    const warn = await run(root);
    assert.equal(warn.code, 0);
    assert.match(warn.out, /CLAIM\s+src\/pages\/New\.tsx:1/);
    assert.match(warn.out, /RATCHET\s+src\/pages\/New\.tsx \[sec\.pentest\] unresolved 0 -> 1/);
    const enf = await run(root, ['--mode', 'enforce']);
    assert.equal(enf.code, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: the ratchet cannot be bypassed by editing a number up, and slack fails enforce mode', async () => {
  const root = tmpRepo(SRC, { baseline: baselineOf('enforce', { 'src/pages/Trust.tsx': { 'cert.soc': 1, 'reg.hipaa': 1, 'reg.pci': 3 } }) });
  try {
    const r = await run(root);
    assert.equal(r.code, 1);
    assert.match(r.out, /slack\s+src\/pages\/Trust\.tsx \[reg\.pci\]/);
    assert.equal((await run(root, ['--write-baseline'])).code, 0); // lowering is always allowed
    assert.equal((await run(root)).code, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: --write-baseline refuses to raise a count unless --allow-increase is given', async () => {
  const root = tmpRepo({ ...SRC, 'src/pages/New.tsx': "export const n = 'HIPAA compliant';" }, { baseline: baselineOf('warn', { 'src/pages/Trust.tsx': { 'cert.soc': 1, 'reg.hipaa': 1 } }) });
  try {
    const refused = await run(root, ['--write-baseline']);
    assert.equal(refused.code, 1);
    assert.match(refused.out, /refusing/);
    assert.equal(JSON.parse(readFileSync(path.join(root, BASELINE), 'utf8')).files['src/pages/New.tsx'], undefined);
    assert.equal((await run(root, ['--write-baseline', '--allow-increase'])).code, 0);
    assert.ok(JSON.parse(readFileSync(path.join(root, BASELINE), 'utf8')).files['src/pages/New.tsx']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: a claim-ok marker or a current register entry removes the finding; an expired entry brings it back', async () => {
  const files = { 'src/pages/Trust.tsx': "export const a = 'SOC 2 Type II'; // claim-ok: roadmap wording, reviewed by compliance\nexport const b = 'HIPAA ready';\n" };
  const root = tmpRepo(files, { baseline: baselineOf('enforce', { 'src/pages/Trust.tsx': { 'reg.hipaa': 1 } }) });
  try {
    assert.equal((await run(root)).code, 0);
    writeFileSync(path.join(root, REGISTER), JSON.stringify(reg([entry({ id: 'reg.hipaa', claim: 'HIPAA ready' })])));
    const covered = await run(root, ['--now', '2026-12-06']);
    assert.match(covered.out, /1 covered by register/);
    assert.equal(covered.code, 1); // baseline now has slack (it still lists the HIPAA occurrence): lock in the improvement
    assert.equal((await run(root, ['--write-baseline'])).code, 0);
    assert.equal((await run(root, ['--now', '2026-12-06'])).code, 0);
    const later = await run(root, ['--now', '2027-06-01']); // evidence expired: the occurrence is unresolved again
    assert.equal(later.code, 1);
    assert.match(later.out, /expired/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: an invalid claim-ok marker is reported and fails enforce mode', async () => {
  const root = tmpRepo({ 'src/a.tsx': "export const a = 'SOC 2'; // claim-ok: fine\n" }, { baseline: baselineOf('enforce', { 'src/a.tsx': { 'cert.soc': 1 } }) });
  try {
    const r = await run(root);
    assert.equal(r.code, 1);
    assert.match(r.out, /MARKER\s+src\/a\.tsx:1/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: a broken register or baseline is a tool error (exit 2) in any mode', async () => {
  const root = tmpRepo(SRC, { baseline: baselineOf('warn', {}) });
  try {
    writeFileSync(path.join(root, REGISTER), '{ nope');
    assert.equal((await run(root)).code, 2);
    writeFileSync(path.join(root, REGISTER), JSON.stringify(reg()));
    writeFileSync(path.join(root, BASELINE), JSON.stringify({ version: 1, mode: 'loud', files: {} }));
    assert.equal((await run(root)).code, 2);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the committed baseline matches the repository (no silent growth since it was written)', async (t) => {
  const repoRoot = path.resolve(HERE, '..', '..');
  if (!existsSync(path.join(repoRoot, 'src'))) return t.skip('src/ not present');
  const r = await run(repoRoot, ['--mode', 'enforce']);
  assert.equal(r.code, 0, r.out.split('\n').slice(0, 12).join('\n'));
  assert.ok([...walk(repoRoot)].length > 0);
});
