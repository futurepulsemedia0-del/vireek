import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ETHICS_CATEGORIES, ETHICS_LIMITS, ETHICS_RELATIONSHIPS } from '../../supabase/functions/_shared/ethics/ethicsReport';
import { EMPTY_SPEAK_UP, SPEAK_UP_CATEGORIES, SPEAK_UP_CONTENT, SPEAK_UP_LIMITS, SPEAK_UP_RELATIONSHIPS, buildSubmitPayload, validateSpeakUp, type SpeakUpValues } from './speakUp';

const ok: SpeakUpValues = { ...EMPTY_SPEAK_UP, category: 'fraud', description: 'x'.repeat(30) };

describe('validateSpeakUp', () => {
  it('accepts a minimal anonymous report', () => expect(validateSpeakUp(ok)).toEqual({}));
  it('requires category and a long enough description', () => {
    const e = validateSpeakUp(EMPTY_SPEAK_UP);
    expect(e.category).toBeTruthy();
    expect(e.description).toBeTruthy();
    expect(validateSpeakUp({ ...ok, description: `  ${'x'.repeat(10)}  ` }).description).toBeTruthy();
  });
  it('requires a reachable contact only when not anonymous', () => {
    expect(validateSpeakUp({ ...ok, anonymous: false }).contact).toBeTruthy();
    expect(validateSpeakUp({ ...ok, anonymous: false, contact: 'nope' }).contact).toBeTruthy();
    expect(validateSpeakUp({ ...ok, anonymous: false, contact: 'a@b.co' })).toEqual({});
    expect(validateSpeakUp({ ...ok, anonymous: true, contact: 'ignored' })).toEqual({});
  });
  it('enforces maximum lengths', () => {
    expect(validateSpeakUp({ ...ok, description: 'x'.repeat(SPEAK_UP_LIMITS.descriptionMax + 1) }).description).toBeTruthy();
    expect(validateSpeakUp({ ...ok, occurredWhen: 'x'.repeat(SPEAK_UP_LIMITS.whenMax + 1) }).occurredWhen).toBeTruthy();
  });
});

describe('buildSubmitPayload', () => {
  it('omits empty optional fields and never sends identity for anonymous reports', () => {
    const p = buildSubmitPayload({ ...ok, name: 'Typed Earlier', contact: 'a@b.co' }, '');
    expect(p).toMatchObject({ action: 'submit', anonymous: true, category: 'fraud' });
    expect(p.name).toBeUndefined();
    expect(p.contact).toBeUndefined();
    expect(p.peopleInvolved).toBeUndefined();
    expect(p.website).toBeUndefined();
  });
  it('sends trimmed contact when identified, and the honeypot when set', () => {
    const p = buildSubmitPayload({ ...ok, anonymous: false, contact: ' a@b.co ', name: ' ' }, 'bot');
    expect(p.contact).toBe('a@b.co');
    expect(p.name).toBeUndefined();
    expect(p.website).toBe('bot');
  });
});

describe('parity with the edge function and the migration', () => {
  it('categories, relationships and limits match the edge schema', () => {
    expect(SPEAK_UP_CATEGORIES.map((c) => c.value).sort()).toEqual([...ETHICS_CATEGORIES].sort());
    expect(SPEAK_UP_RELATIONSHIPS.map((c) => c.value).sort()).toEqual([...ETHICS_RELATIONSHIPS].sort());
    expect(SPEAK_UP_LIMITS).toEqual(ETHICS_LIMITS);
  });
  it('limits match the SQL CHECK constraints', () => {
    const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20290315000000_ethics_reports.sql'), 'utf8');
    expect(sql).toContain(`BETWEEN ${SPEAK_UP_LIMITS.descriptionMin} AND ${SPEAK_UP_LIMITS.descriptionMax}`);
    expect(sql).toContain(`char_length(people_involved) <= ${SPEAK_UP_LIMITS.peopleMax}`);
    expect(sql).toContain(`char_length(occurred_when) <= ${SPEAK_UP_LIMITS.whenMax}`);
    expect(sql).toContain(`BETWEEN ${SPEAK_UP_LIMITS.contactMin} AND ${SPEAK_UP_LIMITS.contactMax}`);
  });
});

describe('legal wording', () => {
  it('promises nothing until counsel has supplied the text', () => {
    expect(SPEAK_UP_CONTENT.noRetaliation).toBeNull();
    expect(SPEAK_UP_CONTENT.confidentiality).toBeNull();
    expect(SPEAK_UP_CONTENT.otherRoutes).toHaveLength(0);
  });
});
