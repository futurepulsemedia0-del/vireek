import { describe, expect, it } from 'vitest';
import {
  EMPTY_CONSENT_FORM, EMPTY_FILTERS, EMPTY_INSIGHT_FORM, consentLabel, consentToForm, daysSince, describeContact, describeObserved, describeResearchError,
  facetCounts, filterConsents, filterInsights, findPrivacyHints, insightToForm, parseConsentForm, parseInsightForm, parseSlugList, summariseConsents,
  summariseInsights, toConsent, toInsight, toRecruitable,
  type ConsentFormValues, type InsightFormValues, type ResearchInsight,
} from './researchInsights';

const TENANT = '22222222-2222-4222-8222-222222222222';
const rawInsight = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'i1', kind: 'finding', title: 'Status button missed with gloves', summary: 'Two of five tapped the wrong control.', evidence: null, quote: null,
  participant_ref: null, participant_consent_recorded: false, source_type: 'usability_session', source_ref: 'S03', evidence_type: 'observed',
  observed_in: 2, of_sessions: '5', severity: 'S1', confidence: 'medium', hypothesis_outcome: null, tags: ['gloves'], feature_areas: ['technician_app'],
  status: 'new', decision: null, decision_reason: null, created_at: '2029-03-01T00:00:00Z', updated_at: '2029-03-01T00:00:00Z', ...over,
});
const insight = (over: Record<string, unknown> = {}): ResearchInsight => toInsight(rawInsight(over));
const form = (over: Partial<InsightFormValues> = {}): InsightFormValues => ({ ...EMPTY_INSIGHT_FORM, title: 'A title', summary: 'A summary', ...over });
const errs = (over: Partial<InsightFormValues>) => { const r = parseInsightForm(form(over)); return r.ok ? {} : r.errors; };

describe('normalisers', () => {
  it('coerces and defaults', () => {
    const i = insight();
    expect(i.of_sessions).toBe(5);
    expect(i.severity).toBe('S1');
    expect(toInsight(rawInsight({ severity: 'S9', kind: 'x', evidence_type: '?' })).severity).toBeNull();
    expect(toInsight(rawInsight({ kind: 'x' })).kind).toBe('hypothesis');
    expect(toInsight(rawInsight({ tags: 'nope' })).tags).toEqual([]);
  });
  it('keeps only known consent scopes', () => {
    expect(toConsent({ id: 'c', tenant_id: TENANT, status: 'granted', scope: ['interview', 'phone_marketing'] }).scope).toEqual(['interview']);
    expect(toRecruitable({ tenant_id: TENANT, scope: ['survey', 'x'], company_name: '' }).company_name).toBeNull();
  });
});

describe('parseSlugList', () => {
  it('slugs, dedupes and reports', () => {
    expect(parseSlugList('Tap target, tap-target; Gloves', 20).slugs).toEqual(['tap_target', 'gloves']);
    expect(parseSlugList('a', 20).invalid).toEqual(['a']);
  });
});

describe('parseInsightForm', () => {
  it('accepts a minimal hypothesis and defaults its outcome', () => {
    const r = parseInsightForm(form());
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value.hypothesis_outcome).toBe('untested'); expect(r.value.evidence).toBeNull(); expect(r.value.tags).toEqual([]); }
  });
  it('accepts a complete finding', () => {
    const r = parseInsightForm(form({
      kind: 'finding', source_ref: 'S03,S04', observed_in: '2', of_sessions: '5', severity: 'S1', confidence: 'medium',
      tags: 'Gloves, tap target', feature_areas: 'technician_app', status: 'planned', decision: 'do', quote: 'I never read it', participant_ref: ' p07 ', participant_consent_recorded: true,
    }));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value.participant_ref).toBe('P07'); expect(r.value.hypothesis_outcome).toBeNull(); expect(r.value.tags).toEqual(['gloves', 'tap_target']); expect(r.value.observed_in).toBe(2); }
  });
  it('requires title and summary and bounds length', () => {
    expect(errs({ title: ' ' }).title).toBeTruthy();
    expect(errs({ summary: '' }).summary).toBeTruthy();
    expect(errs({ title: 'x'.repeat(161) }).title).toBeTruthy();
    expect(errs({ summary: 'x'.repeat(2001) }).summary).toBeTruthy();
    expect(errs({ quote: 'x'.repeat(501), participant_consent_recorded: true }).quote).toBeTruthy();
  });
  it('mirrors: finding needs a source; self-reported cannot be high', () => {
    expect(errs({ kind: 'finding', source_ref: '' }).source_ref).toBeTruthy();
    expect(errs({ kind: 'hypothesis', source_ref: '' }).source_ref).toBeUndefined();
    expect(errs({ evidence_type: 'self_reported', confidence: 'high' }).confidence).toBeTruthy();
    expect(errs({ evidence_type: 'observed', confidence: 'high' }).confidence).toBeUndefined();
  });
  it('mirrors: quotes need consent and pseudonyms', () => {
    expect(errs({ quote: 'hi' }).quote).toMatch(/consent/);
    expect(errs({ quote: 'hi', participant_consent_recorded: true }).quote).toBeUndefined();
    expect(errs({ participant_ref: 'John Smith' }).participant_ref).toBeTruthy();
    expect(errs({ participant_ref: 'P7' }).participant_ref).toBeTruthy();
    expect(errs({ participant_ref: 'P0007' }).participant_ref).toBeUndefined();
  });
  it('mirrors: session counts', () => {
    expect(errs({ observed_in: '6', of_sessions: '5' }).observed_in).toMatch(/more sessions/);
    expect(errs({ observed_in: '5', of_sessions: '5' })).toEqual({});
    expect(errs({ of_sessions: '0' }).of_sessions).toBeTruthy();
    expect(errs({ observed_in: '1.5' }).observed_in).toBeTruthy();
    expect(errs({ observed_in: '-1' }).observed_in).toBeTruthy();
  });
  it('mirrors: decisions', () => {
    expect(errs({ decision: 'wont_do' }).decision_reason).toBeTruthy();
    expect(errs({ decision: 'wont_do', decision_reason: 'Out of scope' })).toEqual({});
    expect(errs({ status: 'wont_fix' }).decision).toBeTruthy();
    expect(errs({ status: 'wont_fix', decision: 'wont_do', decision_reason: 'No' })).toEqual({});
  });
  it('blocks email addresses in every free-text field but allows a bare @', () => {
    for (const k of ['title', 'summary', 'evidence', 'quote', 'decision_reason', 'source_ref'] as const) {
      expect(errs({ [k]: 'ping jane.doe@example.com', participant_consent_recorded: true, kind: k === 'source_ref' ? 'finding' : 'hypothesis' })[k]).toBeTruthy();
    }
    expect(errs({ summary: 'Users type @ in notes' })).toEqual({});
    expect(errs({ title: 'Handle @mentions' })).toEqual({});
  });
  it('validates tags and areas', () => {
    expect(errs({ tags: '9bad' }).tags).toBeTruthy();
    expect(errs({ tags: Array.from({ length: 21 }, (_, i) => `tag_${i}`).join(',') }).tags).toMatch(/20/);
    expect(errs({ feature_areas: Array.from({ length: 11 }, (_, i) => `area_${i}`).join(',') }).feature_areas).toMatch(/10/);
  });
  it('round-trips through insightToForm', () => {
    const i = insight({ quote: 'x', participant_ref: 'P03', participant_consent_recorded: true, decision: 'do', status: 'planned' });
    const r = parseInsightForm(insightToForm(i));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value.tags).toEqual(i.tags); expect(r.value.observed_in).toBe(2); expect(r.value.status).toBe('planned'); expect(r.value.participant_ref).toBe('P03'); }
  });
});

describe('privacy hints', () => {
  const hints = (over: Partial<InsightFormValues>) => findPrivacyHints({ title: '', summary: '', evidence: '', quote: '', decision_reason: '', source_ref: '', ...over });
  it('flags emails, long numbers and self-introductions; stays quiet otherwise', () => {
    expect(hints({ summary: 'mail a@b.co' }).length).toBe(1);
    expect(hints({ evidence: 'call +49 911 1234567' }).join()).toMatch(/phone/);
    expect(hints({ quote: 'My name is Sam' }).join()).toMatch(/pseudonym/);
    expect(hints({ summary: 'Tapped the button 3 times in 12 seconds', source_ref: 'S03' })).toEqual([]);
  });
});

describe('repository views', () => {
  const rows = [
    insight({ id: 'a', status: 'new', severity: 'S0', tags: ['gloves', 'safety'], feature_areas: ['technician_app'] }),
    insight({ id: 'b', kind: 'hypothesis', source_ref: null, status: 'triaged', severity: null, tags: ['gloves'], feature_areas: ['dispatch'], hypothesis_outcome: 'untested', title: 'Dispatchers prefer lists' }),
    insight({ id: 'c', status: 'verified', severity: 'S1', tags: [], feature_areas: ['dispatch'] }),
    insight({ id: 'd', kind: 'hypothesis', source_ref: null, status: 'wont_fix', severity: 'S2', hypothesis_outcome: 'refuted', tags: ['safety'], feature_areas: [] }),
  ];
  it('filters on every dimension', () => {
    const ids = (f: Partial<typeof EMPTY_FILTERS>) => filterInsights(rows, { ...EMPTY_FILTERS, ...f }).map((r) => r.id);
    expect(ids({})).toEqual(['a', 'b', 'c', 'd']);
    expect(ids({ kind: 'hypothesis' })).toEqual(['b', 'd']);
    expect(ids({ status: 'open' })).toEqual(['a', 'b']);
    expect(ids({ status: 'verified' })).toEqual(['c']);
    expect(ids({ tag: 'gloves' })).toEqual(['a', 'b']);
    expect(ids({ area: 'dispatch' })).toEqual(['b', 'c']);
    expect(ids({ severity: 'S1' })).toEqual(['c']);
    expect(ids({ search: 'DISPATCHERS' })).toEqual(['b']);
    expect(ids({ tag: 'gloves', area: 'dispatch', kind: 'hypothesis' })).toEqual(['b']);
  });
  it('counts facets, most used first, stable on ties', () => {
    expect(facetCounts(rows, 'tags')).toEqual([{ value: 'gloves', count: 2 }, { value: 'safety', count: 2 }]);
    expect(facetCounts(rows, 'feature_areas')).toEqual([{ value: 'dispatch', count: 2 }, { value: 'technician_app', count: 1 }]);
  });
  it('summarises', () => {
    expect(summariseInsights(rows)).toEqual({ total: 4, untriaged: 1, findings: 2, untestedHypotheses: 1, urgentOpen: 1 });
  });
  it('describes observation counts without percentages', () => {
    expect(describeObserved({ observed_in: 2, of_sessions: 5 })).toBe('Seen in 2 of 5 sessions');
    expect(describeObserved({ observed_in: 1, of_sessions: null })).toBe('Seen in 1 session');
    expect(describeObserved({ observed_in: null, of_sessions: 1 })).toBe('1 session run');
    expect(describeObserved({ observed_in: null, of_sessions: null })).toBeNull();
  });
});

describe('recruiting consent', () => {
  const cform = (over: Partial<ConsentFormValues> = {}): ConsentFormValues => ({ ...EMPTY_CONSENT_FORM, tenant_id: TENANT, ...over });
  const cerrs = (over: Partial<ConsentFormValues>) => { const r = parseConsentForm(cform(over), '2029-03-15'); return r.ok ? {} : r.errors; };
  it('accepts a request and a complete grant', () => {
    expect(parseConsentForm(cform(), '2029-03-15').ok).toBe(true);
    const r = parseConsentForm(cform({ status: 'granted', scope: ['survey', 'interview'], evidence: 'ticket 55' }), '2029-03-15');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.scope).toEqual(['interview', 'survey']);
  });
  it('mirrors: granted needs a scope and a pointer', () => {
    expect(cerrs({ status: 'granted', evidence: 'x' }).scope).toBeTruthy();
    expect(cerrs({ status: 'granted', scope: ['interview'] }).evidence).toBeTruthy();
    expect(cerrs({ status: 'declined' })).toEqual({});
  });
  it('requires a real account and sane dates and keeps emails out', () => {
    expect(cerrs({ tenant_id: '' }).tenant_id).toBeTruthy();
    expect(cerrs({ last_contacted_on: '2029-02-30' }).last_contacted_on).toBeTruthy();
    expect(cerrs({ last_contacted_on: '2029-03-16' }).last_contacted_on).toMatch(/future/);
    expect(cerrs({ last_contacted_on: '2029-03-15' })).toEqual({});
    expect(cerrs({ evidence: 'see jo@acme.com' }).evidence).toBeTruthy();
    expect(cerrs({ notes: 'jo@acme.com' }).notes).toBeTruthy();
    expect(cerrs({ notes: 'x'.repeat(1001) }).notes).toBeTruthy();
  });
  it('round-trips and helpers behave', () => {
    const c = toConsent({ id: 'c', tenant_id: TENANT, status: 'granted', scope: ['interview'], evidence: 'e', last_contacted_on: '2029-03-01', company_name: 'Acme', email: 'a@x.co' });
    expect(parseConsentForm(consentToForm(c), '2029-03-15').ok).toBe(true);
    expect(consentLabel(c)).toBe('Acme');
    expect(consentLabel({ company_name: null, email: 'a@x.co' })).toBe('a@x.co');
    expect(daysSince('2029-03-01', '2029-03-15')).toBe(14);
    expect(describeContact({ last_contacted_on: null }, '2029-03-15')).toBe('Never contacted');
    expect(describeContact({ last_contacted_on: '2029-03-14' }, '2029-03-15')).toBe('Contacted 1 day ago');
    expect(describeContact({ last_contacted_on: '2029-03-15' }, '2029-03-15')).toBe('Contacted today');
  });
  it('filters and summarises', () => {
    const rows = [
      toConsent({ id: '1', tenant_id: TENANT, status: 'granted', scope: ['interview'], company_name: 'Acme' }),
      toConsent({ id: '2', tenant_id: TENANT, status: 'granted', scope: ['survey'], last_contacted_on: '2029-03-01', email: 'b@x.co' }),
      toConsent({ id: '3', tenant_id: TENANT, status: 'requested' }),
    ];
    expect(filterConsents(rows, 'granted', 'all', '').length).toBe(2);
    expect(filterConsents(rows, 'all', 'survey', '').map((c) => c.id)).toEqual(['2']);
    expect(filterConsents(rows, 'all', 'all', 'ACME').map((c) => c.id)).toEqual(['1']);
    expect(summariseConsents(rows)).toEqual({ total: 3, granted: 2, requested: 1, neverContacted: 1 });
  });
});

describe('describeResearchError', () => {
  it('maps constraints and codes to safe text', () => {
    expect(describeResearchError({ code: '23514', message: 'violates check constraint "research_quote_needs_consent"' }, 'x')).toMatch(/consent/);
    expect(describeResearchError({ code: '23505' }, 'x')).toMatch(/Edit it instead/);
    expect(describeResearchError({ code: '22023', message: 'Research insights must not contain email addresses.' }, 'x')).toMatch(/email/);
    expect(describeResearchError({ code: '42501', message: 'internals' }, 'x')).toBe('Staff access is required for this action.');
    expect(describeResearchError({ code: 'XX000', message: 'boom' }, 'Could not save.')).toBe('Could not save.');
  });
});
