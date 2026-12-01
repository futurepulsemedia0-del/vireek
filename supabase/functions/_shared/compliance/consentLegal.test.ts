// @vitest-environment node
// Pins that adding the legal pack changes NOTHING about the existing consent decision.
import { describe, expect, it } from 'vitest';
import { decideRegionalConsent, type RegionalConsentInput } from './consentContext.ts';
import { decideRegionalConsentWithLegal } from './consentLegal.ts';

const cases: Array<[string, RegionalConsentInput]> = [
  ['DE business, German caller', { legacyNotice: '', businessCountry: 'DE', callerNumber: '+49301234567' }],
  ['DE business, no caller number', { legacyNotice: '', businessCountry: 'DE', callerNumber: null }],
  ['GB business, GB caller', { legacyNotice: '', businessCountry: 'GB', callerNumber: '+442071234567' }],
  ['US business, unmapped NANP caller (legacy preserved)', { legacyNotice: '', businessCountry: 'US', callerNumber: '5550100000' }],
  ['US business, legacy notice present', { legacyNotice: 'Legacy notice.', businessCountry: 'US', callerNumber: '+13055550100' }],
  ['CA business with province, Quebec caller', { legacyNotice: '', businessCountry: 'CA', businessSubdivision: 'ON', callerNumber: '+15145550100' }],
  ['unknown business country', { legacyNotice: '', businessCountry: null, callerNumber: '+61291234567' }],
  ['AU business, French-language prompt', { legacyNotice: '', businessCountry: 'AU', callerNumber: '+33142000000', language: 'fr' }],
];

describe('decideRegionalConsentWithLegal', () => {
  for (const [name, input] of cases) {
    it(`${name}: existing decision fields are identical`, () => {
      const base = decideRegionalConsent(input);
      const { legal, ...rest } = decideRegionalConsentWithLegal(input);
      expect(rest).toEqual(base);
      expect(legal.business.reviewStatus).toBe('draft');
      expect(legal.aiDisclosureBeforeRecordingNotice).toBe(true);
    });
  }

  it('DE business and German caller: Impressum joins the required notices', () => {
    const r = decideRegionalConsentWithLegal(cases[0][1]);
    expect(r.legal.business.region).toBe('DE');
    expect(r.legal.caller?.region).toBe('DE');
    expect(r.legal.requiredNotices).toEqual(['call_recording_consent', 'marketing_consent', 'ai_disclosure', 'cookie_consent', 'impressum']);
  });

  it('caller region comes from the resolver, not a second guess', () => {
    expect(decideRegionalConsentWithLegal(cases[2][1]).legal.caller?.region).toBe('GB');
    expect(decideRegionalConsentWithLegal(cases[5][1]).legal.caller?.region).toBe('CA-QC');
  });

  it('caller is null when the resolver skipped it (legacy paths); business still resolves', () => {
    const legacy = decideRegionalConsentWithLegal(cases[4][1]);
    expect(legacy.legal.caller).toBeNull();
    expect(legacy.legal.business.region).toBe('US-CA'); // no state given => stricter variant
    const preserved = decideRegionalConsentWithLegal(cases[3][1]);
    expect(preserved.legal.caller).toBeNull();
  });

  it('unknown business country resolves to the strictest entry', () => {
    const r = decideRegionalConsentWithLegal(cases[6][1]);
    expect(r.legal.business.region).toBe('UNKNOWN');
    expect(r.legal.business.defaulted).toBe(true);
    expect(r.legal.requiredNotices).toContain('cookie_consent');
  });
});
