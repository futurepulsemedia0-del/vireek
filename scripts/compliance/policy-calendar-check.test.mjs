// node --test scripts/compliance/policy-calendar-check.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REPO_ROOT, SCHEMA, TODO, QUARTERLY_SLUGS, DISCLAIMER,
  draftEntry, addMissingEntries, readmeLinkedFiles, validatePolicyCalendar, loadInputs,
} from './policy-calendar-check.mjs';

const policies = ['access-control', 'incident-response', 'vulnerability-management'].map((slug) => ({
  slug, title: `${slug} policy`, source_path: `docs/compliance/policies/${slug}.md`,
}));
const readme = (files) => `# Policy set\n\n| Policy | File |\n|---|---|\n${files.map((f) => `| Some policy | \`${f}\` |`).join('\n')}\n`;
const goodReadme = readme(policies.map((p) => `${p.slug}.md`));
const goodCalendar = () => ({ schema: SCHEMA, disclaimer: DISCLAIMER, entries: policies.map(draftEntry) });
const run = (calendar, extra = {}) => validatePolicyCalendar({ calendar, policies, readmeText: goodReadme, ...extra });

test('draft entries use the required cadence, TODO placeholders and draft status', () => {
  const byslug = Object.fromEntries(goodCalendar().entries.map((e) => [e.slug, e]));
  assert.equal(byslug['access-control'].review_cadence, 'quarterly');
  assert.equal(byslug['access-control'].review_interval_days, 90);
  assert.equal(byslug['vulnerability-management'].review_cadence, 'quarterly');
  assert.equal(byslug['incident-response'].review_cadence, 'annual');
  assert.equal(byslug['incident-response'].review_interval_days, 365);
  for (const e of Object.values(byslug)) {
    assert.equal(e.owner, TODO);
    assert.equal(e.next_review, TODO);
    assert.equal(e.status, 'draft');
  }
  assert.deepEqual([...QUARTERLY_SLUGS].sort(), ['access-control', 'vulnerability-management']);
});

test('a complete placeholder calendar is valid, and invalid under --strict', () => {
  assert.deepEqual(run(goodCalendar()).errors, []);
  assert.ok(run(goodCalendar(), { strict: true }).errors.some((e) => /still TODO\(owner\)/.test(e)));
});

test('status "approved" is rejected: the calendar is not the approval record', () => {
  const c = goodCalendar();
  c.entries[0].status = 'approved';
  assert.ok(run(c).errors.some((e) => /not allowed here/.test(e)));
});

test('quarterly is mandatory for access and vulnerability policies', () => {
  const c = goodCalendar();
  const e = c.entries.find((x) => x.slug === 'access-control');
  e.review_cadence = 'annual';
  e.review_interval_days = 365;
  assert.ok(run(c).errors.some((m) => /reviewed quarterly/.test(m)));
});

test('cadence and interval must agree; dates must be real or TODO(owner)', () => {
  let c = goodCalendar();
  c.entries[1].review_interval_days = 180;
  assert.ok(run(c).errors.some((m) => /review_interval_days must be 365/.test(m)));
  c = goodCalendar();
  c.entries[0].next_review = '2027-02-30';
  assert.ok(run(c).errors.some((m) => /real YYYY-MM-DD/.test(m)));
  c = goodCalendar();
  c.entries[0].next_review = '2027-03-01';
  assert.deepEqual(run(c).errors, []);
});

test('entries must match the policy files on disk exactly', () => {
  let c = goodCalendar();
  c.entries.pop();
  assert.ok(run(c).errors.some((m) => /has no calendar entry/.test(m)));
  c = goodCalendar();
  c.entries.push(draftEntry({ slug: 'ghost-policy', title: 'Ghost policy', source_path: 'docs/compliance/policies/ghost-policy.md' }));
  assert.ok(run(c).errors.some((m) => /no policy file .*ghost-policy\.md exists/.test(m)));
  c = goodCalendar();
  c.entries.push({ ...c.entries[0] });
  assert.ok(run(c).errors.some((m) => /duplicate slug/.test(m)));
  c = goodCalendar();
  c.entries[0].source_path = 'docs/other/x.md';
  assert.ok(run(c).errors.some((m) => /source_path must be/.test(m)));
});

test('unknown or missing keys and a wrong schema are rejected', () => {
  let c = goodCalendar();
  c.entries[0].extra = 1;
  delete c.entries[1].owner;
  assert.ok(run(c).errors.some((m) => /unknown key "extra"/.test(m)));
  assert.ok(run(c).errors.some((m) => /missing "owner"/.test(m)));
  c = goodCalendar();
  c.schema = 'other';
  assert.ok(run(c).errors.some((m) => /schema must be/.test(m)));
});

test('README table must list only files that exist, each once, and all of them', () => {
  const files = policies.map((p) => `${p.slug}.md`);
  assert.deepEqual(readmeLinkedFiles(readme(files)), files);
  const check = (text) => validatePolicyCalendar({ calendar: goodCalendar(), policies, readmeText: text }).errors;
  assert.ok(check(readme([...files, 'removed-policy.md'])).some((m) => /does not exist/.test(m)));
  assert.ok(check(readme(files.slice(1))).some((m) => /does not list access-control\.md/.test(m)));
  assert.ok(check(readme([...files, files[0]])).some((m) => /more than once/.test(m)));
  assert.ok(check('# no table here').some((m) => /no policy table/.test(m)));
});

test('addMissingEntries appends drafts and never edits existing entries', () => {
  const c = goodCalendar();
  c.entries[0].owner = 'Sara (Security lead)';
  c.entries.pop();
  const { calendar, added } = addMissingEntries(c, policies);
  assert.deepEqual(added, ['vulnerability-management']);
  assert.equal(calendar.entries[0].owner, 'Sara (Security lead)');
  assert.equal(calendar.entries.at(-1).status, 'draft');
  assert.deepEqual(addMissingEntries(null, policies).calendar.entries.map((e) => e.slug), policies.map((p) => p.slug));
});

test('the committed calendar and README match the real policy files', () => {
  const inp = loadInputs(REPO_ROOT);
  assert.equal(inp.parseError, null);
  assert.ok(inp.calendar, 'docs/registers/policy-calendar.json must exist');
  const { errors } = validatePolicyCalendar({ calendar: inp.calendar, policies: inp.policies, readmeText: inp.readmeText });
  assert.deepEqual(errors, []);
  assert.ok(inp.calendar.entries.every((e) => e.status !== 'approved'));
});
