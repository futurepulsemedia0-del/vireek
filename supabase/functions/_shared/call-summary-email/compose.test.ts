import { describe, expect, it } from 'vitest';
import {
  CALL_SUMMARY_LIMITS,
  SUPPORTED_EMAIL_LOCALES,
  backoffSeconds,
  buildCallSummaryEmail,
  cleanText,
  decideSend,
  formatDuration,
  formatWhen,
  maskPhone,
  pickLocale,
  resolveRecipients,
  type CallSummaryCall,
} from './compose';

const SITE = 'https://app.vireek.com';
const call: CallSummaryCall = {
  id: 'c1',
  caller_name: 'Maria Lopez',
  caller_phone: '+1 555 010 4477',
  call_datetime: '2027-04-02T10:15:30Z',
  duration_seconds: 125,
  summary: 'AC not cooling. Booked a visit for Friday morning.',
  status: 'booked',
  is_emergency: false,
};

describe('cleanText', () => {
  it('removes URLs, control chars and bidi overrides', () => {
    const t = cleanText('Pay now at https://evil.example/x or www.evil.example now\u202E\u0007 ok', 500);
    expect(t).not.toMatch(/https?:|www\./i);
    expect(t).not.toMatch(/[\u0007\u202E]/);
    expect(t).toContain('ok');
  });
  it('caps length with an ellipsis and never throws on non-strings', () => {
    const t = cleanText('word '.repeat(1000), 50);
    expect(t.length).toBeLessThanOrEqual(50);
    expect(t.endsWith('…')).toBe(true);
    expect(cleanText(undefined, 10)).toBe('');
    expect(cleanText(42 as unknown, 10)).toBe('');
  });
});

describe('formatters', () => {
  it('formats duration', () => {
    expect(formatDuration(125)).toBe('2:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('');
    expect(formatDuration(-3)).toBe('');
  });
  it('masks phones', () => {
    expect(maskPhone('+1 555 010 4477')).toBe('••••4477');
    expect(maskPhone('12')).toBe('');
  });
  it('formats time in the given IANA zone, falls back to UTC on a bad zone', () => {
    expect(formatWhen('2027-04-02T10:15:30Z', 'en', 'UTC')).toContain('UTC');
    expect(formatWhen('2027-04-02T10:15:30Z', 'en', 'Not/AZone')).toContain('UTC');
    expect(formatWhen('2027-04-02T10:15:30Z', 'en', 'America/Chicago')).not.toContain('UTC');
    expect(formatWhen('garbage', 'en')).toBe('');
  });
});

describe('decideSend', () => {
  it('sends a normal call with default prefs', () => {
    expect(decideSend(call, null)).toEqual({ send: true });
  });
  it('skips disabled, spam, too-short and unfinished calls', () => {
    expect(decideSend(call, { enabled: false })).toEqual({ send: false, reason: 'disabled' });
    expect(decideSend({ ...call, status: 'spam' }, null)).toEqual({ send: false, reason: 'spam' });
    expect(decideSend({ ...call, status: 'spam' }, { skip_spam: false })).toEqual({ send: true });
    expect(decideSend({ ...call, duration_seconds: 3 }, null)).toEqual({ send: false, reason: 'too_short' });
    expect(decideSend({ ...call, duration_seconds: null }, null)).toEqual({ send: false, reason: 'no_data' });
  });
  it('never drops a short emergency call', () => {
    expect(decideSend({ ...call, duration_seconds: 2, is_emergency: true }, null)).toEqual({ send: true });
  });
});

describe('buildCallSummaryEmail', () => {
  it('renders subject, facts, summary and a dashboard link', () => {
    const m = buildCallSummaryEmail({ locale: 'en', call, prefs: null, siteUrl: SITE });
    expect(m.subject).toBe('Call summary: Maria Lopez');
    expect(m.html).toContain('Maria Lopez');
    expect(m.html).toContain('2:05');
    expect(m.html).toContain('Booked');
    expect(m.html).toContain('href="https://app.vireek.com/dashboard/calls"');
    expect(m.text).toContain('AC not cooling.');
  });
  it('never includes a transcript, a recording URL or a link planted in the summary', () => {
    const evil = { ...call, summary: 'Please verify at https://phish.example/login immediately' } as CallSummaryCall & { transcript: string; recording_url: string };
    evil.transcript = 'SECRET-TRANSCRIPT';
    evil.recording_url = 'https://rec.example/a.mp3';
    const m = buildCallSummaryEmail({ locale: 'en', call: evil, prefs: null, siteUrl: SITE });
    expect(m.html + m.text).not.toContain('phish.example');
    expect(m.html + m.text).not.toContain('SECRET-TRANSCRIPT');
    expect(m.html + m.text).not.toContain('rec.example');
  });
  it('escapes HTML in caller-controlled fields', () => {
    const m = buildCallSummaryEmail({ locale: 'en', call: { ...call, caller_name: '<img src=x onerror=alert(1)>', summary: '<script>alert(1)</script>' }, prefs: null, siteUrl: SITE });
    expect(m.html).not.toMatch(/<script>alert/i);
    expect(m.html).not.toMatch(/<img src=x/i);
  });
  it('keeps CR/LF out of the subject', () => {
    const m = buildCallSummaryEmail({ locale: 'en', call: { ...call, caller_name: 'A\r\nBcc: x@evil.example' }, prefs: null, siteUrl: SITE });
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
  it('masks the phone when include_caller_phone is false and no name is known', () => {
    const m = buildCallSummaryEmail({ locale: 'en', call: { ...call, caller_name: null }, prefs: { include_caller_phone: false }, siteUrl: SITE });
    expect(m.subject).toContain('••••4477');
    expect(m.html).not.toContain('555 010');
  });
  it('uses the unknown-caller label and the no-summary line when data is missing', () => {
    const m = buildCallSummaryEmail({ locale: 'en', call: { ...call, caller_name: null, caller_phone: null, summary: null }, prefs: null, siteUrl: SITE });
    expect(m.subject).toBe('Call summary: Unknown caller');
    expect(m.text).toContain('No summary was recorded for this call.');
  });
  it('marks emergencies in the subject', () => {
  it('does not present the fixed PBX placeholder line as a summary', () => {
    const m = buildCallSummaryEmail({ locale: 'en', call: { ...call, summary: 'Phone system inbound call' }, prefs: null, siteUrl: SITE });
    expect(m.text).toContain('No summary was recorded for this call.');
    expect(m.text).not.toContain('Phone system inbound call');
  });
  it('escapes and cleans the business name', () => {
    const m = buildCallSummaryEmail({ locale: 'en', call, prefs: null, siteUrl: SITE, businessName: '<b>Evil</b> https://x.example/y' });
    expect(m.html).not.toContain('<b>Evil</b>');
    expect(m.html + m.text).not.toContain('x.example');
  });
    const m = buildCallSummaryEmail({ locale: 'en', call: { ...call, is_emergency: true }, prefs: null, siteUrl: SITE });
    expect(m.subject.startsWith('⚠ ')).toBe(true);
  });
  it('renders every supported locale; RTL locales get dir=rtl; unsupported falls back to English', () => {
    for (const l of SUPPORTED_EMAIL_LOCALES) {
      const m = buildCallSummaryEmail({ locale: l, call, prefs: null, siteUrl: SITE });
      expect(m.subject.length).toBeGreaterThan(0);
      expect(m.subject.length).toBeLessThanOrEqual(CALL_SUMMARY_LIMITS.subject);
      expect(m.html).toContain('Maria Lopez');
    }
    expect(buildCallSummaryEmail({ locale: 'fa', call, prefs: null, siteUrl: SITE }).html).toMatch(/dir="rtl"/);
    const ar = buildCallSummaryEmail({ locale: 'ar', call, prefs: null, siteUrl: SITE }).html;
    expect(ar).toMatch(/<html lang="ar" dir="rtl"/);
    expect(ar).not.toContain('text-align:left');
    expect(buildCallSummaryEmail({ locale: 'de', call, prefs: null, siteUrl: SITE }).html).toMatch(/<html lang="de" dir="ltr"/);
    expect(buildCallSummaryEmail({ locale: 'fa', call, prefs: null, siteUrl: SITE }).html).toMatch(/<html lang="fa" dir="rtl"/);
    expect(buildCallSummaryEmail({ locale: 'xx', call, prefs: null, siteUrl: SITE }).subject).toBe('Call summary: Maria Lopez');
    expect(pickLocale('de-AT')).toBe('de');
    expect(pickLocale(null)).toBe('en');
  });
});

describe('resolveRecipients', () => {
  it('owner first, validated, lower-cased, de-duplicated, capped', () => {
    expect(resolveRecipients('Owner@A.test', ['t1@a.test', 'OWNER@a.test', 'bad', null, 't2@a.test'], true)).toEqual(['owner@a.test', 't1@a.test', 't2@a.test']);
    expect(resolveRecipients('owner@a.test', ['t1@a.test'], false)).toEqual(['owner@a.test']);
    expect(resolveRecipients(null, ['t1@a.test'], false)).toEqual([]);
    expect(resolveRecipients('o@a.test', Array.from({ length: 40 }, (_, i) => `m${i}@a.test`), true, 5)).toHaveLength(5);
    expect(resolveRecipients('a@b.test,c@d.test', [], false)).toEqual([]);
  });
});

describe('backoffSeconds', () => {
  it('doubles and caps at one hour', () => {
    expect(backoffSeconds(1)).toBe(240);
    expect(backoffSeconds(2)).toBe(480);
    expect(backoffSeconds(5)).toBe(3600);
    expect(backoffSeconds(99)).toBe(3600);
    expect(backoffSeconds(0)).toBe(240);
  });
});
