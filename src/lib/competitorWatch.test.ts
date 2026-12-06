import { describe, expect, it } from 'vitest';
import { emptyDraft, hostOf, isStale, sortSources, statusTone, summarizeRun, validateDraft, type CompetitorWatchRow, type WatchDraft } from './competitorWatch';

const draft = (over: Partial<WatchDraft> = {}): WatchDraft => ({ ...emptyDraft(), competitor: 'Rival Co', sourceUrl: 'https://rival.example/pricing', ...over });
const row = (over: Partial<CompetitorWatchRow>): CompetitorWatchRow => ({
  id: 'x', competitor: 'A', source_url: 'https://a.example/p', source_kind: 'pricing', enabled: true, last_checked_at: null, last_status: null,
  last_error_code: null, last_changed_at: null, change_summary: null, created_at: '2026-01-01T00:00:00Z', ...over,
});

describe('validateDraft', () => {
  it('accepts a valid https page and trims', () => {
    const r = validateDraft(draft({ competitor: '  Rival Co ', sourceUrl: ' https://rival.example/pricing ' }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload).toEqual({ competitor: 'Rival Co', source_url: 'https://rival.example/pricing', source_kind: 'pricing' });
  });
  it('requires a competitor and a URL', () => {
    const r = validateDraft(draft({ competitor: ' ', sourceUrl: '' }));
    expect(r.ok === false && r.errors).toEqual({ competitor: 'competitorRequired', sourceUrl: 'urlRequired' });
  });
  it.each([
    ['http://rival.example/p', 'urlNotHttps'],
    ['ftp://rival.example/p', 'urlNotHttps'],
    ['https://user:pw@rival.example/p', 'urlCredentials'],
    ['rival.example/pricing', 'urlInvalid'],
    ['https://rival.example/a b', 'urlInvalid'],
  ])('rejects %s', (u, key) => {
    const r = validateDraft(draft({ sourceUrl: u }));
    expect(r.ok === false && r.errors.sourceUrl).toBe(key);
  });
  it('caps lengths', () => {
    expect(validateDraft(draft({ competitor: 'x'.repeat(121) })).ok).toBe(false);
    expect(validateDraft(draft({ sourceUrl: `https://rival.example/${'a'.repeat(2000)}` })).ok).toBe(false);
  });
});

describe('helpers', () => {
  it('hostOf falls back to the raw text', () => {
    expect(hostOf('https://rival.example/pricing')).toBe('rival.example');
    expect(hostOf('nonsense')).toBe('nonsense');
  });
  it('isStale: never-checked is not stale; over 30 days is', () => {
    const now = new Date('2026-12-05T00:00:00Z');
    expect(isStale(null, now)).toBe(false);
    expect(isStale('2026-11-20T00:00:00Z', now)).toBe(false);
    expect(isStale('2026-10-01T00:00:00Z', now)).toBe(true);
    expect(isStale('garbage', now)).toBe(false);
  });
  it('statusTone covers every status', () => {
    expect(statusTone(null)).toBe('neutral');
    expect(statusTone('changed')).toBe('warning');
    expect(statusTone('failed')).toBe('danger');
    expect(statusTone('blocked_robots')).toBe('danger');
    expect(statusTone('unchanged')).toBe('success');
    expect(statusTone('first_snapshot')).toBe('info');
  });
  it('sortSources: latest change first, never-changed last, then by name', () => {
    const out = sortSources([
      row({ id: '1', competitor: 'Zed' }),
      row({ id: '2', competitor: 'Bee', last_changed_at: '2026-11-01T00:00:00Z' }),
      row({ id: '3', competitor: 'Aye' }),
      row({ id: '4', competitor: 'Cee', last_changed_at: '2026-12-01T00:00:00Z' }),
    ]).map((r) => r.id);
    expect(out).toEqual(['4', '2', '3', '1']);
  });
  it('summarizeRun counts checked, changed, problems and skipped', () => {
    expect(summarizeRun([
      { id: '1', competitor: 'a', status: 'changed' },
      { id: '2', competitor: 'b', status: 'unchanged' },
      { id: '3', competitor: 'c', status: 'failed', code: 'TIMEOUT' },
      { id: '4', competitor: 'd', status: 'blocked_robots' },
      { id: '5', competitor: 'e', status: 'skipped_recent' },
    ])).toEqual({ checked: 4, changed: 1, problems: 2, skipped: 1 });
  });
});
