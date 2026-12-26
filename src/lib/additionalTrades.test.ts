import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ADDITIONAL_TRADES, industryLabel } from './additionalTrades';
import { QUALIFICATION_QUESTIONS, sanitizeAnswers } from './signupQualificationCore';
import { TRADES as TALENT } from './talentNetwork';
import { tradeFromIndustry } from './outcomeNetwork';
import { tradeSlugFor } from './onboardingTradeDefaults';
import { INDUSTRY_OPTIONS } from '../pages/onboarding/types';
import { ADDITIONAL_TRADE_SLUGS, ADDITIONAL_PRIORITY_NOTES, ADDITIONAL_WEATHER_TRADES } from '../../supabase/functions/_shared/additionalTrades';
import { detectEmergencyText } from '../../supabase/functions/_shared/voice-resilience/emergencyFastPath';

const slugs: string[] = ADDITIONAL_TRADES.map((t) => t.value);
const read = (p: string) => readFileSync(p, 'utf8');

describe('additional industries', () => {
  it('has 23 unique, database-safe slugs', () => {
    expect(new Set(slugs).size).toBe(23);
    for (const s of slugs) expect(s).toMatch(/^[a-z][a-z_]{1,30}$/);
  });

  it('is offered everywhere an industry can be chosen', () => {
    const signup = QUALIFICATION_QUESTIONS.find((q) => q.id === 'trade')!.options.map((o) => o.value);
    const wizard = INDUSTRY_OPTIONS.map((o) => o.value);
    const page = read('src/pages/OnboardingPage.tsx');
    for (const s of slugs) {
      expect(signup).toContain(s);
      expect(wizard).toContain(s);
      expect(page).toContain(`value: '${s}'`);
      expect(TALENT.map(([v]) => v)).toContain(s);
      expect(sanitizeAnswers({ trade: s })).toEqual({ trade: s });
    }
  });

  it('matches the Deno mirror and the migration', () => {
    expect([...ADDITIONAL_TRADE_SLUGS]).toEqual(slugs);
    const sql = read('supabase/migrations/20290414000000_additional_trades.sql');
    for (const s of slugs) expect(sql.split(`'${s}'`).length - 1).toBe(3);
  });

  it('has a label in every shipped language', () => {
    for (const lang of ['en', 'es', 'fr', 'de', 'ja', 'zh', 'hi', 'ar', 'fa']) {
      const trade = JSON.parse(read(`src/locales/${lang}/firstCall.json`)).trade;
      for (const s of slugs) expect(trade[s], `${lang}.${s}`).toBeTruthy();
    }
  });

  it('never borrows another trade’s price book or benchmarks', () => {
    for (const s of slugs) {
      expect(tradeSlugFor(s)).toBeNull();
      expect(tradeFromIndustry(s)).toBe('other');
    }
  });

  it('only refers to known slugs for weather', () => {
    for (const s of [...Object.values(ADDITIONAL_WEATHER_TRADES).flat(), ...Object.keys(ADDITIONAL_PRIORITY_NOTES)]) expect(slugs).toContain(s);
  });

  it('speaks readable names', () => {
    expect(industryLabel('tree_care')).toBe('Tree care');
    expect(industryLabel('general_home_services')).toBe('General home services');
    expect(industryLabel('')).toBe('Home services');
    expect(industryLabel('constructor')).toBe('constructor');
  });

  it('treats people stuck in an elevator as an emergency', () => {
    expect(detectEmergencyText('Someone is stuck in the elevator').emergency).toBe(true);
    expect(detectEmergencyText('Our elevator needs its yearly service').emergency).toBe(false);
  });
});
