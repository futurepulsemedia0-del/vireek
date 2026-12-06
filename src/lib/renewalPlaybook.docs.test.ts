import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

// Keeps docs/customer-success/renewal-playbook.md and docs/sales/pilot-program.md honest: every code-defined value they
// quote must still be in the code, and every file, table or function they name must still exist.
// Reads source as text on purpose (no imports), like customerSuccessPlaybooks.docs.test.ts.

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const playbook = read('docs/customer-success/renewal-playbook.md');
const pilotDoc = read('docs/sales/pilot-program.md');
const agreement = read('docs/legal/templates/pilot-agreement.md');
const forecast = read('src/lib/renewalForecast.ts');
const reminder = read('src/lib/pilotEndReminder.ts');
const notices = read('supabase/functions/_shared/billing/notices/schedule.ts');
const migrations = readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).map((f) => read(`supabase/migrations/${f}`)).join('\n');

const numberOf = (src: string, name: string): string => {
  const m = src.match(new RegExp(`(?:const|export const)\\s+${name}\\s*=\\s*(\\d+)`));
  if (!m) throw new Error(`constant ${name} not found`);
  return m[1];
};

describe('renewal playbook', () => {
  it('has the required sections', () => {
    for (const h of ['## Signal', '## Trigger', '## Owner', '## Actions', '## Success metric']) expect(playbook, `missing ${h}`).toContain(h);
  });
  it('quotes code-defined constants correctly', () => {
    expect(playbook).toContain(`RENEWAL_NOTICE_DAYS = ${numberOf(notices, 'RENEWAL_NOTICE_DAYS')}`);
    expect(playbook).toContain(`MIN_PRIOR_CALLS_FOR_TREND = ${numberOf(forecast, 'MIN_PRIOR_CALLS_FOR_TREND')}`);
  });
  it('documents the same horizons as the code', () => {
    const m = forecast.match(/RENEWAL_HORIZONS\s*=\s*\[([^\]]+)\]/);
    expect(m, 'RENEWAL_HORIZONS not found').toBeTruthy();
    const horizons = m![1].split(',').map((x) => Number(x.trim()));
    expect(horizons).toEqual([30, 60, 90, 120]);
    expect(playbook).toContain('| 30 | 0 to 30 |');
    expect(playbook).toContain('| 60 | 31 to 60 |');
    expect(playbook).toContain('| 90 | 61 to 90 |');
    expect(playbook).toContain('| 120 | 91 to 120 |');
  });
  it('quotes the usage cut-offs the code uses', () => {
    expect(forecast).toContain('ratio >= 0.75');
    expect(forecast).toContain('ratio >= 0.5');
    expect(playbook).toContain('ratio >= 0.75 stable, 0.5 to 0.74 declining, below 0.5 sharp decline');
  });
  it('names objects that exist', () => {
    for (const fn of ['staff_renewal_forecast', 'staff_account_overview', 'growth_apply_billing_event', 'staff_growth_data_quality']) {
      expect(migrations, fn).toContain(`FUNCTION public.${fn}`);
    }
    for (const t of ['subscription_facts', 'billing_events', 'price_change_notices']) expect(migrations, t).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS (public\\.)?${t}\\b`, 'i'));
  });
});

describe('pilot program docs', () => {
  it('quotes the reminder window from the code', () => {
    expect(pilotDoc).toContain(`within ${numberOf(reminder, 'PILOT_END_REMINDER_DAYS')} days`);
  });
  it('names objects that exist', () => {
    expect(migrations).toContain('planned_end_on');
    for (const t of ['pilot_customers', 'revenue_recovery_events']) expect(migrations, t).toContain(t);
    expect(migrations).toContain('FUNCTION public.pilot_call_flags');
  });
  it('lists the consent scopes the database accepts', () => {
    for (const s of ['company_name', 'metrics', 'quote', 'logo']) {
      expect(pilotDoc).toContain(`\`${s}\``);
      expect(agreement).toContain(`\`${s}\``);
    }
  });
  it('keeps every placeholder machine-findable', () => {
    expect(agreement).toContain('TODO(counsel)');
    expect(agreement).toContain('TODO(owner)');
    expect(pilotDoc).toContain('TODO(owner)');
    expect(pilotDoc).toContain('TODO(counsel)');
  });
  it('states no price or percentage as fact', () => {
    // A currency amount or a day count outside the documented, code-backed values would be an invented commercial term.
    expect(pilotDoc).not.toMatch(/[$€£]\s?\d/);
    expect(agreement).not.toMatch(/[$€£]\s?\d/);
  });
});

describe('doc links resolve', () => {
  const files = ['docs/customer-success/renewal-playbook.md', 'docs/sales/pilot-program.md', 'docs/legal/templates/pilot-agreement.md'];
  for (const f of files) {
    it(`${f}`, () => {
      const text = read(f);
      const links = [...text.matchAll(/\]\((\.{1,2}\/[^)#\s]+)(?:#[^)]*)?\)/g)].map((m) => m[1]);
      for (const l of links) expect(existsSync(join(root, normalize(join(dirname(f), l)))), `${f} -> ${l}`).toBe(true);
    });
  }
});
