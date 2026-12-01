import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COUNSEL_TODO, EU_MEMBER_CODES, LEGAL_PACK_SIGNOFF, LEGAL_REGION_IDS, NOTICE_KINDS, REGIONAL_LEGAL,
  legalPackFor, legalPackStatus, legalRegionFromLocale, listOpenTodos, resolveLegalRegion, showImpressumInBanner, strictestNotices,
  type LegalRegionId, type LegalRegionInput,
} from './packLegal';
import { EU_COUNTRY_CODES } from './packData';
import { regimesFor } from './packPrivacy';
import { consentRequirementsFor } from '../regionConfig/consentHooks';
import { LEGAL_SLOT_KEYS } from '../regionConfig/legalSlots';
import { applySignals } from '../consent/engine';

// One representative input per region (used by the cross-checks below).
const REP: Record<LegalRegionId, LegalRegionInput> = {
  'US': { country: 'US', subdivision: 'TX' }, 'US-CA': { country: 'US', subdivision: 'CA' },
  'CA': { country: 'CA', subdivision: 'ON' }, 'CA-QC': { country: 'CA', subdivision: 'QC' },
  'GB': { country: 'GB' }, 'EU': { country: 'FR' }, 'DE': { country: 'DE' }, 'AT': { country: 'AT' },
  'CH': { country: 'CH' }, 'AU': { country: 'AU' }, 'UNKNOWN': { country: 'JP' },
};

describe('regional legal pack: structure', () => {
  it('has one entry per region id with all five notice kinds', () => {
    expect(Object.keys(REGIONAL_LEGAL).sort()).toEqual([...LEGAL_REGION_IDS].sort());
    for (const id of LEGAL_REGION_IDS) {
      const e = REGIONAL_LEGAL[id];
      expect(e.id).toBe(id);
      expect(Object.keys(e.notices).sort()).toEqual([...NOTICE_KINDS].sort());
      expect(e.todos[0]).toMatch(/^TODO\(counsel\)/);
    }
  });

  it('ships no legal text: every template is an empty, counsel-flagged slot with a unique id', () => {
    const ids = new Set<string>();
    for (const id of LEGAL_REGION_IDS) {
      for (const k of NOTICE_KINDS) {
        const n = REGIONAL_LEGAL[id].notices[k];
        expect(n.body).toBeNull();
        expect(n.todo).toBe(COUNSEL_TODO);
        expect(n.templateId).toBe(`${id}.${k}`);
        ids.add(n.templateId);
        if (n.slotKey) expect(LEGAL_SLOT_KEYS).toContain(n.slotKey);
      }
    }
    expect(ids.size).toBe(LEGAL_REGION_IDS.length * NOTICE_KINDS.length);
  });

  it('every notice path is a real route in App.tsx', () => {
    const app = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const paths = new Set<string>();
    for (const id of LEGAL_REGION_IDS) {
      for (const k of NOTICE_KINDS) { const p = REGIONAL_LEGAL[id].notices[k].path; if (p) paths.add(p); }
      const rights = REGIONAL_LEGAL[id].flags.privacyRightsPath; if (rights) paths.add(rights);
    }
    for (const p of paths) expect(app.includes(`path="${p}"`)).toBe(true);
  });

  it('is immutable at runtime', () => {
    expect(() => { (REGIONAL_LEGAL.DE.notices.impressum as { level: string }).level = 'not_proposed'; }).toThrow(TypeError);
    expect(() => { (REGIONAL_LEGAL.US.flags as { honorGpc: boolean }).honorGpc = false; }).toThrow(TypeError);
  });

  it('stays in draft until counsel sign-off is recorded', () => {
    expect(LEGAL_PACK_SIGNOFF).toBeNull();
    expect(legalPackStatus()).toBe('draft');
    expect(legalPackStatus({ counsel: ' ', date: '2027-01-01' })).toBe('draft');
    expect(legalPackStatus({ counsel: 'Kanzlei X', date: '01.01.2027' })).toBe('draft');
    expect(legalPackStatus({ counsel: 'Kanzlei X', date: '2027-01-01' })).toBe('approved');
  });
});

describe('resolveLegalRegion', () => {
  const rows: Array<[string, LegalRegionInput | null | undefined, LegalRegionId, boolean]> = [
    ['US TX', { country: 'US', subdivision: 'TX' }, 'US', false],
    ['US CA lowercase', { country: 'us', subdivision: 'ca' }, 'US-CA', false],
    ['US without state => stricter variant', { country: 'US' }, 'US-CA', true],
    ['Canada ON', { country: 'CA', subdivision: 'ON' }, 'CA', false],
    ['Canada QC', { country: 'CA', subdivision: 'qc' }, 'CA-QC', false],
    ['Canada without province => stricter variant', { country: 'CA' }, 'CA-QC', true],
    ['GB', { country: 'GB' }, 'GB', false], ['AU', { country: 'AU' }, 'AU', false],
    ['DE', { country: 'de' }, 'DE', false], ['AT', { country: 'AT' }, 'AT', false], ['CH', { country: 'CH' }, 'CH', false],
    ['FR', { country: 'FR' }, 'EU', false], ['IE', { country: 'IE' }, 'EU', false], ['SE', { country: 'SE' }, 'EU', false],
    ['JP not modelled', { country: 'JP' }, 'UNKNOWN', true], ['3-letter code', { country: 'USA' }, 'UNKNOWN', true],
    ['empty', {}, 'UNKNOWN', true], ['null', null, 'UNKNOWN', true], ['undefined', undefined, 'UNKNOWN', true],
  ];
  for (const [name, input, id, defaulted] of rows) {
    it(name, () => expect(resolveLegalRegion(input)).toEqual({ id, defaulted }));
  }

  it('covers exactly the 27 EU members that the regional packs list', () => {
    expect(EU_MEMBER_CODES).toHaveLength(27);
    expect([...EU_MEMBER_CODES]).toEqual([...EU_COUNTRY_CODES].sort());
  });
});

describe('legalRegionFromLocale (a hint, never an authority)', () => {
  const rows: Array<[string | null | undefined, LegalRegionInput]> = [
    ['de-DE', { country: 'DE' }], ['de-AT', { country: 'AT' }], ['en-us', { country: 'US' }], ['fr-CA', { country: 'CA' }],
    ['zh-Hant-TW', { country: 'TW' }], ['de', {}], ['zh-Hant', {}], ['es-419', {}], ['', {}], [null, {}], [undefined, {}], ['not a tag', {}],
  ];
  for (const [tag, out] of rows) it(String(tag), () => expect(legalRegionFromLocale(tag)).toEqual(out));
});

describe('strictest-by-default', () => {
  it('every region requires AI disclosure, cookie, call-recording and marketing notices', () => {
    for (const id of LEGAL_REGION_IDS) {
      for (const k of ['ai_disclosure', 'cookie_consent', 'call_recording_consent', 'marketing_consent'] as const) {
        expect(REGIONAL_LEGAL[id].notices[k].level).toBe('required');
      }
    }
  });

  it('pins what the product already does: opt-in cookies, GPC honoured, reject equal to accept, AI disclosure first', () => {
    for (const id of LEGAL_REGION_IDS) {
      const f = REGIONAL_LEGAL[id].flags;
      expect(f.cookieModel).toBe('opt_in');
      expect(f.honorGpc).toBe(true);
      expect(f.rejectEqualToAccept).toBe(true);
      expect(f.aiDisclosureBeforeRecordingNotice).toBe(true);
    }
    // The cookie engine really does switch marketing off under GPC / DNT.
    expect(applySignals({ analytics: true, marketing: true }, { gpc: true, dnt: false }).marketing).toBe(false);
    expect(applySignals({ analytics: true, marketing: true }, { gpc: false, dnt: true }).marketing).toBe(false);
  });

  it('Impressum: required in DE, proposed in AT/CH/EU/unknown, not proposed elsewhere', () => {
    const lv = (id: LegalRegionId) => REGIONAL_LEGAL[id].notices.impressum.level;
    expect(lv('DE')).toBe('required');
    for (const id of ['AT', 'CH', 'EU', 'UNKNOWN'] as const) expect(lv(id)).toBe('proposed');
    for (const id of ['US', 'US-CA', 'CA', 'CA-QC', 'GB', 'AU'] as const) expect(lv(id)).toBe('not_proposed');
  });

  it('only Germany puts an Impressum link into the cookie banner', () => {
    for (const id of LEGAL_REGION_IDS) expect(showImpressumInBanner(legalPackFor(REP[id]))).toBe(id === 'DE');
  });

  it('strictestNotices takes the stricter level across parties and ignores nulls', () => {
    const us = legalPackFor(REP.US); const de = legalPackFor(REP.DE);
    expect(strictestNotices(us)).toEqual(['call_recording_consent', 'marketing_consent', 'ai_disclosure', 'cookie_consent']);
    expect(strictestNotices(us, de)).toEqual([...NOTICE_KINDS]);
    expect(strictestNotices(null, undefined)).toEqual([]);
  });
});

describe('stays in step with the existing regional tables', () => {
  for (const id of LEGAL_REGION_IDS) {
    it(`${id}: regimes equal packPrivacy.regimesFor`, () => {
      const r = REP[id];
      expect([...REGIONAL_LEGAL[id].regimes]).toEqual(regimesFor(r.country ?? '', r.subdivision));
    });
    it(`${id}: marketingExplicitOptIn equals consentHooks`, () => {
      const r = REP[id];
      const p = consentRequirementsFor(r.country ?? '', r.subdivision).purposes.find((x) => x.purpose === 'marketing_email');
      expect(REGIONAL_LEGAL[id].flags.marketingExplicitOptIn).toBe(p?.explicitChoiceSuggested);
    });
    it(`${id}: representative input resolves back to the same region`, () => {
      expect(resolveLegalRegion(REP[id]).id).toBe(id);
    });
  }
});

describe('legalPackFor / listOpenTodos', () => {
  it('returns a draft view with required and proposed lists in NOTICE_KINDS order', () => {
    const v = legalPackFor({ country: 'AT' });
    expect(v.region).toBe('AT');
    expect(v.reviewStatus).toBe('draft');
    expect(v.required.map((n) => n.kind)).toEqual(['call_recording_consent', 'marketing_consent', 'ai_disclosure', 'cookie_consent']);
    expect(v.proposed.map((n) => n.kind)).toEqual(['impressum']);
    expect(legalPackFor(undefined).region).toBe('UNKNOWN');
  });

  it('lists open items, each marked for counsel or the owner, without duplicates', () => {
    const todos = listOpenTodos();
    expect(todos.length).toBeGreaterThan(10);
    expect(new Set(todos).size).toBe(todos.length);
    for (const t of todos) expect(t).toMatch(/^TODO\((counsel|owner)\)/);
  });
});
