import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from './pin-actions.mjs';

const sha = 'a'.repeat(40);
test('scan finds pinned, unpinned and ignores local/docker uses', () => {
  const r = scan([
    `  - uses: actions/checkout@${sha} # v4.2.2`,
    '  - uses: actions/setup-node@v4',
    '  - uses: actions/attest-build-provenance@PIN-ME # v2.4.0',
    '  - uses: ./local-action',
    '  - uses: docker://alpine:3',
    '    run: echo uses: nothing',
  ].join('\n'));
  assert.equal(r.length, 3);
  assert.equal(r[0].tag, 'v4.2.2');
  assert.equal(r[1].tag, 'v4');
  assert.equal(r[2].tag, 'v2.4.0');
});

import { pinText } from './pin-actions.mjs';

test('pinText rewrites floating tags and placeholders, keeps pinned lines', () => {
  const input = [
    `  - uses: actions/checkout@${sha} # v4.2.2`,
    '  - uses: actions/setup-node@v4',
    '  - uses: actions/attest-build-provenance@PIN-ME # v2.4.0',
    '  - uses: ./local-action',
  ].join('\n');
  const calls = [];
  const out = pinText(input, (action, tag) => { calls.push(`${action}@${tag}`); return 'b'.repeat(40); });
  assert.equal(out.pinned, 2);
  assert.deepEqual(calls, ['actions/setup-node@v4', 'actions/attest-build-provenance@v2.4.0']);
  const lines = out.text.split('\n');
  assert.equal(lines[0], `  - uses: actions/checkout@${sha} # v4.2.2`);
  assert.equal(lines[1], `  - uses: actions/setup-node@${'b'.repeat(40)} # v4`);
  assert.equal(lines[2], `  - uses: actions/attest-build-provenance@${'b'.repeat(40)} # v2.4.0`);
  assert.equal(lines[3], '  - uses: ./local-action');
});

test('pinText refuses a placeholder without a tag comment', () => {
  assert.throws(() => pinText('  - uses: actions/checkout@PIN-ME', () => 'c'.repeat(40)), /trailing/);
});
