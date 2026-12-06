import { describe, expect, it } from 'vitest';
import {
  AI_MASK,
  DEFAULT_POLICY,
  applyPolicy,
  applyToJson,
  applyToRows,
  createStreamFilter,
  entropy,
  normalizePolicy,
  scanText,
  type DlpPolicy,
  type DlpType,
} from './scanner';

// Provider-shaped tokens are assembled at runtime so repository secret scanners do not flag these fixtures.
const j = (...parts: string[]) => parts.join('');
const b64url = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const types = (text: string): DlpType[] => scanText(text).map((f) => f.type);
const hit = (text: string, type: DlpType) => expect(types(text), text).toContain(type);
const miss = (text: string, type?: DlpType) => (type ? expect(types(text), text).not.toContain(type) : expect(types(text), text).toEqual([]));

const FAKE = {
  aws: j('AKIA', 'Z3F7Q2K5M6N7P2R4'),
  gh: j('ghp', '_', 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr9St0UvWx12'),
  ghPat: j('github_pat', '_', '11ABCDEFG0AbCdEfGhIjKl_mNoPqRsTuVwXyZ0123456789aBcDeFgHiJkLmNoPqRsTu'),
  stripe: j('sk', '_live_', '4eC39HqLyjWDarjtT1zdp7dc'),
  stripeWh: j('whsec', '_', 'Qx7LmN2pRt5VwYz8AbCdEf3G'),
  slack: j('xox', 'b-', '123456789012-1234567890123-AbCdEfGhIjKlMnOpQrStUvWx'),
  google: j('AIza', 'SyD3xK9mQ2rT5vWy8ZaB1cD4eF6gH7iJ0kL'),
  anthropic: j('sk', '-ant-', 'api03-Zk8Jq2Lm5Np7Rt9Vx3Yb6Dc4Fg1Hs0WaE'),
  sendgrid: j('SG', '.', 'AbCdEfGhIjKlMnOpQrStUv', '.', 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789ABCDEFG'),
  twilio: j('SK', '0123456789abcdef0123456789abcdef'),
  pem: ['-----BEGIN RSA PRIVATE KEY-----', 'MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gun', '-----END RSA PRIVATE KEY-----'].join('\n'),
  jwt: [b64url('{"alg":"HS256","typ":"JWT"}'), b64url('{"sub":"1234567890","role":"service_role"}'), 'dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk'].join('.'),
};

describe('cards: true positives', () => {
  it.each([
    ['Visa', '4111111111111111'],
    ['Visa spaced', '4111 1111 1111 1111'],
    ['Visa dashed', '4111-1111-1111-1111'],
    ['Visa 13', '4222222222222'],
    ['Visa 4012', '4012888888881881'],
    ['Mastercard', '5555555555554444'],
    ['Mastercard 2-series', '2223003122003222'],
    ['Amex', '378282246310005'],
    ['Amex spaced 4-6-5', '3782 822463 10005'],
    ['Discover', '6011111111111117'],
    ['JCB', '3530111333300000'],
    ['Diners 14', '30569309025904'],
  ])('%s', (_n, card) => {
    hit(`Card on file: ${card}.`, 'card');
    hit(card, 'card');
  });
});

describe('cards: false positives that must stay untouched', () => {
  it.each([
    ['fails Luhn', '4111111111111112'],
    ['all zeros', '0000000000000000'],
    ['all ones', '1111111111111111'],
    ['no issuer prefix', '1234567890123456'],
    ['epoch millis (13 digits)', '1700000000000'],
    ['phone with country code', '+1 415 555 0132'],
    ['20-digit identifier', '41111111111111111111'],
    ['mixed separators', '4111-1111 1111-1111'],
    ['ISO timestamp', '2024-05-17 10:20:30'],
    ['uuid', '3f2b8c1e-9a4d-4e7b-8c3f-1a2b3c4d5e6f'],
    ['dotted', '4111.1111.1111.1111'],
  ])('%s', (_n, text) => miss(text, 'card'));
  it('finds a valid card next to other numbers (regression: greedy match used to swallow it)', () => {
    hit('4111111111111111 123-45-6789', 'card');
    hit('4111 1111 1111 1111 123', 'card');
    hit('total 250 4111-1111-1111-1111', 'card');
    expect(scanText('4111111111111111 5555555555554444').filter((f) => f.type === 'card')).toHaveLength(2);
    expect(scanText('4111 1111 1111 1111, 5555 5555 5555 4444').filter((f) => f.type === 'card')).toHaveLength(2);
  });
  it('reports exact offsets of the card, not of the neighbours', () => {
    const text = 'qty 12 4111 1111 1111 1111 end';
    const [f] = scanText(text).filter((x) => x.type === 'card');
    expect(text.slice(f.start, f.end)).toBe('4111 1111 1111 1111');
  });
  it('does not match digits inside a longer digit run', () => {
    miss('99994111111111111111999', 'card');
  });
});

describe('SSN / ITIN', () => {
  it.each([
    ['dashed', 'My number is 123-45-6789 ok', 'ssn'],
    ['spaced', 'SSN 123 45 6789', 'ssn'],
    ['plain with label', 'SSN: 078051120', 'ssn'],
    ['plain with long label', 'Social Security Number 219099999', 'ssn'],
    ['ITIN', 'ITIN 912-70-1234', 'itin'],
    ['ITIN 9xx-94', 'tax id 987-94-4321', 'itin'],
  ] as const)('%s', (_n, text, type) => hit(text, type));

  it.each([
    ['area 000', '000-12-3456'],
    ['area 666', '666-12-3456'],
    ['area 900 with non-ITIN group', '900-12-3456'],
    ['group 00', '123-00-6789'],
    ['serial 0000', '123-45-0000'],
    ['nine bare digits, no label', 'Order 123456789 shipped'],
    ['phone 3-3-4', '415-555-0132'],
    ['date', '2024-05-17'],
    ['ZIP+4', '94105-1234'],
    ['extra trailing digit', 'ref 123-45-67890'],
    ['letter glued before', 'A123-45-6789'],
    ['preceded by hyphen run', 'x-123-45-6789'],
    ['version string', 'build 12.34.56789'],
  ])('%s is not an SSN', (_n, text) => {
    miss(text, 'ssn');
    miss(text, 'itin');
  });
});

describe('IBAN, Canadian SIN, UK NINO', () => {
  it.each(['DE89 3704 0044 0532 0130 00', 'DE89370400440532013000', 'GB82 WEST 1234 5698 7654 32', 'FR14 2004 1010 0505 0001 3M02 606', 'NL91ABNA0417164300'])('IBAN %s', (iban) => hit(`Pay to ${iban} today`, 'iban'));
  it.each(['DE89 3704 0044 0532 0130 01', 'DE12 3456', 'XX89 3704 0044 0532 0130 00', 'de89370400440532013000'])('not an IBAN: %s', (t) => miss(t, 'iban'));

  it('Canadian SIN needs a label and a valid checksum', () => {
    hit('SIN: 046 454 286', 'ca_sin');
    hit('Social Insurance Number 046-454-286', 'ca_sin');
    miss('046 454 286', 'ca_sin'); // no label
    miss('SIN: 123 456 789', 'ca_sin'); // fails Luhn
  });

  it('UK NINO respects the prefix and suffix rules', () => {
    hit('NI number AB 12 34 56 C', 'uk_nino');
    hit('JG123456A', 'uk_nino');
    for (const bad of ['BG 12 34 56 A', 'ZZ 12 34 56 A', 'AB 12 34 56 E', 'ab 12 34 56 c', 'QQ 12 34 56 C', 'AB 12 34 5 C']) miss(bad, 'uk_nino');
  });
});

describe('secrets: true positives', () => {
  it.each([
    ['AWS access key', FAKE.aws, 'aws_access_key'],
    ['GitHub token', FAKE.gh, 'github_token'],
    ['GitHub fine-grained token', FAKE.ghPat, 'github_token'],
    ['Stripe live secret', FAKE.stripe, 'stripe_secret'],
    ['Stripe webhook secret', FAKE.stripeWh, 'stripe_secret'],
    ['Slack token', FAKE.slack, 'slack_token'],
    ['Google API key', FAKE.google, 'google_api_key'],
    ['Anthropic key', FAKE.anthropic, 'ai_api_key'],
    ['SendGrid key', FAKE.sendgrid, 'sendgrid_key'],
    ['Twilio key', FAKE.twilio, 'twilio_key'],
    ['private key block', FAKE.pem, 'private_key'],
    ['JWT', FAKE.jwt, 'jwt'],
    ['database URL password', 'DATABASE_URL=postgres://admin:Sup3rS3cretPw@db.internal:5432/app', 'db_url_password'],
    ['api_key assignment', 'api_key = "k3J9xQ2mZp7LwR4tYb8N"', 'generic_secret'],
    ['password colon', 'password: Tr0ub4dor&3xyz', 'generic_secret'],
    ['JSON secret', '{"client_secret":"Zx9Qw3Er7Ty2Ui5Op1As"}', 'generic_secret'],
  ] as const)('%s', (_n, text, type) => {
    hit(`config below\n${text}\nend`, type);
  });

  it('an unterminated private key block is still caught (a stream may cut it)', () => {
    hit(['-----BEGIN PRIVATE KEY-----', 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7'].join('\n'), 'private_key');
  });
});

describe('secrets: false positives that must stay untouched', () => {
  it.each([
    ['AWS documentation example', 'AKIAIOSFODNN7EXAMPLE'],
    ['Stripe publishable key (public by design)', j('pk', '_live_', '51HqLyjWDarjtT1zdp7dcAbCdEfGhIj')],
    ['Stripe test key', j('sk', '_test_', '4eC39HqLyjWDarjtT1zdp7dc')],
    ['sk- but a normal word', 'the sk-learn library'],
    ['git commit sha', '9fceb02d0ae598e95dc970b74767f19372d61af8'],
    ['sha256', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['uuid', '3f2b8c1e-9a4d-4e7b-8c3f-1a2b3c4d5e6f'],
    ['truncated JWT-looking text', 'eyJhbGciOi.eyJzdWIiOi.abc'],
    ['JWT-shaped but header is not JSON', j('eyJ', 'AAAAAAAAAAAA', '.eyJ', 'BBBBBBBBBBBB', '.', 'CCCCCCCCCCCC')],
    ['placeholder key', 'api_key = YOUR_API_KEY'],
    ['env placeholder', 'client_secret=${CLIENT_SECRET}'],
    ['masked value', 'password = ********'],
    ['template', 'token: <your-token-here>'],
    ['word value', 'password: required'],
    ['numeric value', 'token: 12345678'],
    ['empty value', 'secret = ""'],
    ['prose about passwords', 'The password must be at least 8 characters and the API key rotates monthly.'],
    ['db url without password', 'postgres://localhost:5432/app'],
    ['db url placeholder password', 'postgres://user:password@localhost:5432/app'],
    ['plain base64 image prefix', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='],
  ])('%s', (_n, text) => miss(text));
});

describe('entropy helper', () => {
  it('orders structured text below random-looking strings', () => {
    expect(entropy('aaaaaaaaaaaa')).toBe(0);
    expect(entropy('passwordpassword')).toBeLessThan(3);
    expect(entropy('k3J9xQ2mZp7LwR4tYb8N')).toBeGreaterThan(3.5);
    expect(entropy('')).toBe(0);
  });
});

describe('overlaps and robustness', () => {
  it('reports each value once and never returns the matched text', () => {
    const text = `card 4111 1111 1111 1111 and ${FAKE.aws}`;
    const f = scanText(text);
    expect(f.map((x) => x.type).sort()).toEqual(['aws_access_key', 'card']);
    expect(JSON.stringify(f)).not.toContain('4111');
    expect(JSON.stringify(f)).not.toContain('AKIA');
  });
  it('a secret wins over an ID-looking run inside it', () => {
    const text = j('sk', '_live_', '4111111111111111aBcDeFgHiJkL');
    const f = scanText(text);
    expect(f).toHaveLength(1);
    expect(f[0].category).toBe('secret');
  });
  it('handles empty, non-string and huge input without throwing', () => {
    expect(scanText('')).toEqual([]);
    expect(scanText(undefined as unknown as string)).toEqual([]);
    expect(scanText(null as unknown as string)).toEqual([]);
    expect(() => scanText('9'.repeat(200_000))).not.toThrow();
  });
  it('scans a megabyte of ordinary text quickly (no catastrophic backtracking)', () => {
    const para = 'The quick brown fox jumps over 13 lazy dogs at 10:45 on 2024-05-17, invoice 48213, order 99120345, call 415-555-0132. api_key is rotated monthly; password policy applies. ';
    const big = para.repeat(Math.ceil(1_000_000 / para.length));
    const t0 = Date.now();
    expect(scanText(big)).toEqual([]);
    expect(Date.now() - t0).toBeLessThan(4000);
  });
  it('adversarial repetitive input stays fast', () => {
    const t0 = Date.now();
    scanText('api_key'.repeat(20_000));
    scanText(('1 ').repeat(100_000));
    scanText('-'.repeat(200_000));
    scanText('password='.repeat(20_000));
    expect(Date.now() - t0).toBeLessThan(6000);
  });
  it('category filter limits what is looked for', () => {
    const text = `4111111111111111 ${FAKE.aws}`;
    expect(scanText(text, ['card']).map((f) => f.type)).toEqual(['card']);
    expect(scanText(text, ['secret']).map((f) => f.type)).toEqual(['aws_access_key']);
    expect(scanText(text, [])).toEqual([]);
  });
});

describe('normalizePolicy', () => {
  it('garbage becomes the defaults, never "off"', () => {
    for (const bad of [null, undefined, 5, 'x', [], {}, { enabled: 'no' }, { actions: 'x' }, { actions: { export: { card: 'allow' } } }]) {
      expect(normalizePolicy(bad)).toEqual(DEFAULT_POLICY);
    }
  });
  it('honours explicit choices only', () => {
    const p = normalizePolicy({ enabled: true, actions: { export: { ssn: 'block', secret: 'off' }, ai: { card: 'audit' } }, maskStyle: { report: 'full', ai: 'bogus' }, exemptColumns: [' SSN_Last4 ', 7, '', 'x'.repeat(100), 'ssn_last4'] });
    expect(p.actions.export.ssn).toBe('block');
    expect(p.actions.export.secret).toBe('off');
    expect(p.actions.export.card).toBe('block'); // untouched default
    expect(p.actions.ai.card).toBe('audit');
    expect(p.maskStyle.report).toBe('full');
    expect(p.maskStyle.ai).toBe('full'); // invalid -> default
    expect(p.exemptColumns).toEqual(['ssn_last4']);
    expect(normalizePolicy({ enabled: false }).enabled).toBe(false);
  });
  it('does not mutate the shared defaults', () => {
    const p = normalizePolicy({ actions: { ai: { card: 'off' } } });
    p.actions.ai.card = 'block';
    expect(DEFAULT_POLICY.actions.ai.card).toBe('mask');
  });
  it('caps exempt columns', () => {
    expect(normalizePolicy({ exemptColumns: Array.from({ length: 200 }, (_, i) => `c${i}`) }).exemptColumns).toHaveLength(50);
  });
});

describe('applyPolicy', () => {
  const policy = (over: Partial<DlpPolicy['actions']>): DlpPolicy => ({ ...DEFAULT_POLICY, actions: { ...DEFAULT_POLICY.actions, ...over } });

  it('AI: masks with the contract token and reports counts only', () => {
    const r = applyPolicy('Card 4242 4242 4242 4242, SSN 123-45-6789.', DEFAULT_POLICY, 'ai');
    expect(r.outcome).toBe('masked');
    expect(r.value).toBe(`Card ${AI_MASK}, SSN ${AI_MASK}.`);
    expect(r.summary).toEqual({ byType: { card: 1, ssn: 1 }, total: 2 });
  });
  it('report: keeps the last 4 and the separators', () => {
    expect(applyPolicy('Card 4111 1111 1111 1111', DEFAULT_POLICY, 'report').value).toBe('Card **** **** **** 1111');
    expect(applyPolicy('SSN 123-45-6789', DEFAULT_POLICY, 'report').value).toBe('SSN ***-**-6789');
  });
  it("'full' style hides everything", () => {
    const p: DlpPolicy = { ...DEFAULT_POLICY, maskStyle: { ...DEFAULT_POLICY.maskStyle, report: 'full' } };
    const v = applyPolicy('SSN 123-45-6789', p, 'report').value;
    expect(v).not.toMatch(/6789/);
  });
  it('secrets are always fully replaced, with a label', () => {
    const v = applyPolicy(`key ${FAKE.aws} end`, DEFAULT_POLICY, 'report').value;
    expect(v).toBe('key [REDACTED aws access key] end');
    expect(v).not.toContain('AKIA');
  });
  it('export defaults: card blocks, SSN is audit-only (passes through, but is counted)', () => {
    expect(applyPolicy('4111111111111111', DEFAULT_POLICY, 'export').outcome).toBe('blocked');
    const ssn = applyPolicy('123-45-6789', DEFAULT_POLICY, 'export');
    expect(ssn.outcome).toBe('allow');
    expect(ssn.value).toBe('123-45-6789');
    expect(ssn.summary.total).toBe(1);
  });
  it('strictest action wins within one text', () => {
    const p = policy({ report: { card: 'block', ssn: 'mask', id: 'mask', secret: 'mask' } });
    expect(applyPolicy('4111111111111111 123-45-6789', p, 'report').outcome).toBe('blocked');
  });
  it('a category set to off is neither changed nor counted', () => {
    const p = policy({ ai: { card: 'off', ssn: 'mask', id: 'mask', secret: 'mask' } });
    const r = applyPolicy('4111111111111111 and 123-45-6789', p, 'ai');
    expect(r.value).toBe(`4111111111111111 and ${AI_MASK}`);
    expect(r.summary.byType).toEqual({ ssn: 1 });
  });
  it('mixed actions: only mask/block categories are rewritten, audit ones are left', () => {
    const p = policy({ ai: { card: 'mask', ssn: 'audit', id: 'mask', secret: 'mask' } });
    expect(applyPolicy('4111111111111111 123-45-6789', p, 'ai').value).toBe(`${AI_MASK} 123-45-6789`);
  });
  it('disabled policy and empty text are no-ops', () => {
    expect(applyPolicy('4111111111111111', { ...DEFAULT_POLICY, enabled: false }, 'ai').value).toBe('4111111111111111');
    expect(applyPolicy('', DEFAULT_POLICY, 'ai').outcome).toBe('allow');
  });
  it('null policy falls back to defaults (fail closed, not open)', () => {
    expect(applyPolicy('4111111111111111', null, 'ai').outcome).toBe('masked');
  });
  it('is idempotent: masked output has nothing left to find', () => {
    for (const surface of ['ai', 'report'] as const) {
      const once = applyPolicy(`a 4111 1111 1111 1111 b 123-45-6789 c ${FAKE.aws} d ${FAKE.jwt}`, DEFAULT_POLICY, surface).value;
      const twice = applyPolicy(once, DEFAULT_POLICY, surface);
      expect(twice.outcome).toBe('allow');
      expect(twice.value).toBe(once);
    }
  });
  it('leaves surrounding text byte-for-byte intact', () => {
    const r = applyPolicy('  line1\n\tSSN 123-45-6789 \u00e9\u4e2d  \nline3 ', DEFAULT_POLICY, 'ai');
    expect(r.value).toBe(`  line1\n\tSSN ${AI_MASK} \u00e9\u4e2d  \nline3 `);
  });
});

describe('applyToRows (exports)', () => {
  const rows = [
    { id: '1', name: 'Ana', notes: 'paid with 4111 1111 1111 1111', ssn_last4: '6789' },
    { id: '2', name: 'Bo', notes: 'call back', ssn_last4: '1234' },
    { id: '3', name: 'Cy', notes: `token ${FAKE.gh}`, ssn_last4: '' },
  ];
  it('blocks on default export policy (card/secret) and points at row + column, never values', () => {
    const r = applyToRows(rows, DEFAULT_POLICY);
    expect(r.outcome).toBe('blocked');
    expect(r.locations).toEqual([{ row: 0, column: 'notes', type: 'card' }, { row: 2, column: 'notes', type: 'github_token' }]);
    const dump = JSON.stringify({ s: r.summary, l: r.locations });
    expect(dump).not.toMatch(/4111|ghp_/);
  });
  it('masks only the affected cells and leaves other rows as the same objects', () => {
    const p: DlpPolicy = { ...DEFAULT_POLICY, actions: { ...DEFAULT_POLICY.actions, export: { card: 'mask', ssn: 'mask', id: 'mask', secret: 'mask' } } };
    const r = applyToRows(rows, p);
    expect(r.outcome).toBe('masked');
    expect(r.value[0].notes).toBe('paid with **** **** **** 1111');
    expect(r.value[0].name).toBe('Ana');
    expect(r.value[1]).toBe(rows[1]);
    expect(String(r.value[2].notes)).toBe('token [REDACTED github token]');
    expect(rows[0].notes).toContain('4111'); // input untouched
  });
  it('exempt columns are skipped (case-insensitive)', () => {
    const p: DlpPolicy = { ...DEFAULT_POLICY, exemptColumns: ['NOTES'] };
    expect(applyToRows(rows, p).outcome).toBe('allow');
  });
  it('ignores non-string cells and empty input', () => {
    expect(applyToRows([{ a: 4111111111111111, b: null, c: true, d: { x: 1 } }], DEFAULT_POLICY).outcome).toBe('allow');
    expect(applyToRows([], DEFAULT_POLICY).outcome).toBe('allow');
  });
  it('audit-only hits are counted but the rows pass unchanged', () => {
    const r = applyToRows([{ n: 'SSN 123-45-6789' }], DEFAULT_POLICY);
    expect(r.outcome).toBe('allow');
    expect(r.summary.total).toBe(1);
    expect(r.locations).toEqual([{ row: 0, column: 'n', type: 'ssn' }]);
  });
  it('caps the number of reported locations', () => {
    const many = Array.from({ length: 500 }, () => ({ n: '123-45-6789' }));
    expect(applyToRows(many, DEFAULT_POLICY).locations.length).toBe(50);
  });
});

describe('applyToJson (reports)', () => {
  it('masks nested strings and secret-named keys, leaves numbers alone', () => {
    const input = { title: 'Q3', rows: [{ note: 'card 4111111111111111', amount: 4111111111111111 }], settings: { api_key: 'k3J9xQ2mZp7LwR4tYb8N', stripe_webhook_secret: 'whatever-value-123' }, ok: true };
    const r = applyToJson(input, DEFAULT_POLICY, 'report');
    expect(r.outcome).toBe('masked');
    const out = r.value as typeof input;
    expect(out.rows[0].note).toBe('card ************1111');
    expect(out.rows[0].amount).toBe(4111111111111111);
    expect(out.settings.api_key).toContain('REDACTED');
    expect(out.settings.stripe_webhook_secret).toContain('REDACTED');
    expect(out.title).toBe('Q3');
    expect(JSON.stringify(input)).toContain('k3J9xQ2mZp7LwR4tYb8N'); // input is not mutated
  });
  it('does not treat placeholder or short values under secret-named keys as secrets', () => {
    expect(applyToJson({ password: 'required', token: 'abc', api_key: 'YOUR_API_KEY' }, DEFAULT_POLICY, 'report').outcome).toBe('allow');
  });
  it('blocks when the policy says so', () => {
    const p: DlpPolicy = { ...DEFAULT_POLICY, actions: { ...DEFAULT_POLICY.actions, report: { card: 'block', ssn: 'mask', id: 'mask', secret: 'mask' } } };
    expect(applyToJson({ a: '4111111111111111' }, p, 'report').outcome).toBe('blocked');
  });
  it('survives cycles-of-depth and odd input', () => {
    let deep: Record<string, unknown> = { v: '4111111111111111' };
    for (let i = 0; i < 40; i++) deep = { n: deep };
    expect(() => applyToJson(deep, DEFAULT_POLICY)).not.toThrow();
    expect(applyToJson(null, DEFAULT_POLICY).outcome).toBe('allow');
    expect(applyToJson(42, DEFAULT_POLICY).outcome).toBe('allow');
  });
});

describe('createStreamFilter (AI streaming)', () => {
  const run = (text: string, sizes: number[], policy: DlpPolicy | null = DEFAULT_POLICY) => {
    const f = createStreamFilter(policy, 'ai');
    let out = '';
    let aborted = false;
    let i = 0;
    let k = 0;
    while (i < text.length && !aborted) {
      const size = sizes[k++ % sizes.length];
      const r = f.push(text.slice(i, i + size));
      out += r.forward;
      aborted = r.abort;
      i += size;
    }
    if (!aborted) {
      const r = f.flush();
      out += r.forward;
      aborted = r.abort;
    }
    return { out, aborted, f };
  };
  const filler = 'Thanks for waiting. Here is the summary you asked for, in plain words. '.repeat(4);

  it('masks a card split across chunk boundaries, for every chunk size', () => {
    const text = `${filler}Your card is 4242 4242 4242 4242 on file. ${filler}`;
    const expected = applyPolicy(text, DEFAULT_POLICY, 'ai').value;
    for (const size of [1, 2, 3, 5, 7, 13, 31, 64, 200]) {
      const { out } = run(text, [size]);
      expect(out, `chunk=${size}`).toBe(expected);
      expect(out).not.toContain('4242');
    }
  });
  it('masks SSN, AWS key, JWT and private key blocks split into odd chunks', () => {
    const text = `${filler}SSN 123-45-6789. key ${FAKE.aws}. jwt ${FAKE.jwt}. pem:\n${FAKE.pem}\n${filler}`;
    const expected = applyPolicy(text, DEFAULT_POLICY, 'ai').value;
    for (const sizes of [[1], [3], [7, 2, 11], [50], [97], [400]]) {
      const { out } = run(text, sizes);
      expect(out, `sizes=${sizes}`).toBe(expected);
      for (const leak of ['123-45-6789', 'AKIAZ3F7', 'eyJhbGci', 'MIIEowIB', 'BEGIN RSA PRIVATE KEY']) expect(out).not.toContain(leak);
    }
  });
  it('passes clean text through unchanged', () => {
    const text = `${filler}Invoice 48213 is due on 2024-05-17. Call 415-555-0132. ${filler}`;
    for (const size of [1, 4, 19, 120]) expect(run(text, [size]).out).toBe(text);
  });
  it('a long token still arriving is not forwarded in pieces', () => {
    const f = createStreamFilter(DEFAULT_POLICY, 'ai');
    let forwarded = `${f.push('prefix text ' + ' '.repeat(120)).forward}`;
    for (const part of [FAKE.jwt.slice(0, 40), FAKE.jwt.slice(40, 80), FAKE.jwt.slice(80)]) forwarded += f.push(part).forward;
    forwarded += f.push(' trailing words that keep going for a good while so the hold-back window moves on').forward;
    forwarded += f.flush().forward;
    expect(forwarded).not.toContain('eyJ');
    expect(forwarded).toContain(AI_MASK);
  });
  it('block mode aborts and forwards nothing from the offending region onwards', () => {
    const p: DlpPolicy = { ...DEFAULT_POLICY, actions: { ...DEFAULT_POLICY.actions, ai: { card: 'block', ssn: 'mask', id: 'mask', secret: 'mask' } } };
    const { out, aborted, f } = run(`${filler}card 4111111111111111 ${filler}`, [9], p);
    expect(aborted).toBe(true);
    expect(out).not.toContain('4111');
    expect(f.outcome()).toBe('blocked');
    expect(f.push('more').abort).toBe(true);
  });
  it('audit mode forwards everything but still counts', () => {
    const p: DlpPolicy = { ...DEFAULT_POLICY, actions: { ...DEFAULT_POLICY.actions, ai: { card: 'audit', ssn: 'audit', id: 'audit', secret: 'audit' } } };
    const text = `${filler}123-45-6789 ${filler}`;
    const { out, f } = run(text, [11], p);
    expect(out).toBe(text);
    expect(f.summary().total).toBe(1);
    expect(f.outcome()).toBe('allow');
  });
  it('summary and outcome reflect what was masked', () => {
    const { f } = run(`${filler}4242 4242 4242 4242 ${filler}`, [10]);
    expect(f.outcome()).toBe('masked');
    expect(f.summary()).toEqual({ byType: { card: 1 }, total: 1 });
  });
  it('disabled policy forwards immediately with no buffering', () => {
    const f = createStreamFilter({ ...DEFAULT_POLICY, enabled: false }, 'ai');
    expect(f.push('4111111111111111')).toEqual({ forward: '4111111111111111', abort: false });
    expect(f.flush()).toEqual({ forward: '', abort: false });
  });
  it('short replies are held until flush and still masked', () => {
    const f = createStreamFilter(DEFAULT_POLICY, 'ai');
    expect(f.push('Your SSN is 123-45-6789.').forward).toBe('');
    expect(f.flush().forward).toBe(`Your SSN is ${AI_MASK}.`);
  });
  it('never emits more or less text than it was given (aside from masks)', () => {
    const text = 'ordinary words '.repeat(500);
    expect(run(text, [17]).out).toBe(text);
  });
});
