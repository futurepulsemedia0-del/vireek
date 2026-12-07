import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCOPES } from '@/lib/customerReferences';

// Keeps docs/cs/csm-model.md and docs/marketing/reference-program.md honest: every code-defined fact they quote
// must still be in the code, and every path they name must still exist. Reads source as text on purpose.
const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const csm = read('docs/cs/csm-model.md');
const program = read('docs/marketing/reference-program.md');
const pricing = read('src/lib/pricing.ts');
const successTools = read('src/lib/successTools.ts');
const explorer = read('supabase/functions/_shared/staff/accountExplorer.ts');

describe('docs/cs/csm-model.md', () => {
  it('quotes the public support line of every plan', () => {
    const lines: Array<[string, string]> = [
      ['free', 'Community support'], ['starter', 'Standard email support'], ['professional', 'Priority support'],
      ['business', 'Dedicated Slack channel support'], ['enterprise', 'Dedicated account manager'],
    ];
    for (const [id, line] of lines) {
      expect(pricing, id).toContain(`id: '${id}'`);
      expect(pricing, line).toContain(`'${line}'`);
      expect(csm, line).toContain(line);
      expect(csm, id).toContain(`\`${id}\``);
    }
    expect(read('src/pages/EnterprisePage.tsx')).toMatch(/named Customer Success Manager/);
  });

  it('quoted thresholds still exist in the code', () => {
    expect(successTools).toMatch(/NPS_FRESH_DAYS = 90/);
    expect(csm).toContain('NPS_FRESH_DAYS = 90');
    expect(explorer).toMatch(/score >= 75 \? 'healthy' : score >= 50 \? 'watch' : score >= 25 \? 'at_risk' : 'critical'/);
    expect(csm).toContain('healthy >= 75, watch 50-74, at_risk 25-49, critical < 25');
    expect(successTools).toMatch(/health\.band === 'critical' \|\| score < 40 \|\| \(detractor && score < 60\)/);
    expect(read('src/lib/customerHealth.ts')).toMatch(/score < 50 \|\| s\.subscription_status === 'past_due' \? 'high' : score < 75 \? 'medium' : 'low'/);
    expect(read('src/lib/customerHealth.ts')).toMatch(/tickets_open >= 3/);
  });

  it('every named code path, table and function exists', () => {
    const migrations = ['20260915000000_csm_onboarding_and_nps.sql', '20270503000000_subscription_cancellations.sql', '20290304000000_staff_cs_tasks.sql', '20290304000000_support_proactive_health.sql']
      .map((f) => read(`supabase/migrations/${f}`)).join('\n');
    for (const n of ['onboarding_bookings', 'subscription_cancellations', 'staff_cs_tasks', 'staff_customer_health', 'cancel_scheduled', 'paused', 'resumed', 'dunning_stage']) {
      expect(csm, n).toContain(n);
    }
    for (const n of ['onboarding_bookings', 'subscription_cancellations', 'staff_cs_tasks', 'staff_customer_health']) expect(migrations, n).toContain(n);
    for (const p of [
      'src/lib/successTools.ts', 'src/lib/pricing.ts', 'src/lib/customerHealth.ts', 'src/pages/EnterprisePage.tsx', 'supabase/functions/_shared/staff/accountExplorer.ts',
      'supabase/functions/manage-subscription-cancellation/index.ts', 'docs/customer-success/at-risk.md', 'docs/customer-success/README.md', 'docs/support/tier-model.md', 'docs/pricing/change-control.md',
    ]) expect(existsSync(join(root, p)), p).toBe(true);
  });

  it('keeps the placeholders and the owner checklist', () => {
    expect(csm).toContain('TODO(owner)');
    expect(csm).toContain('TODO(counsel)');
    expect(csm).toContain('## 6. What I need from you');
    expect(csm).not.toMatch(/\b\d+\s*(accounts per|:1)\b/i);
  });
});

describe('docs/marketing/reference-program.md', () => {
  it('lists every scope the database allows', () => {
    for (const s of SCOPES) expect(program, s).toContain(`\`${s}\``);
  });

  it('names things that exist', () => {
    for (const p of [
      'supabase/migrations/20290315000000_customer_references.sql', 'src/lib/customerReferences.ts', 'src/pages/StaffCustomerReferencesPage.tsx',
      'src/lib/customerStories.ts', 'docs/cs/csm-model.md',
    ]) {
      expect(existsSync(join(root, p)), p).toBe(true);
    }
    expect(read('src/App.tsx')).toContain('path="/staff/customer-references"');
    expect(program).toContain('/staff/customer-references');
    expect(read('src/lib/customerStories.ts')).toMatch(/export function isConsentComplete/);
    expect(program).toContain('isConsentComplete');
  });

  it('the ownership-register entry the doc points to exists and its anchor resolves', () => {
    const data = JSON.parse(read('docs/data/ownership-register.data.json')) as { entries: Record<string, { retentionRef?: string }> };
    expect(data.entries.customer_references?.retentionRef).toBe('docs/marketing/reference-program.md#retention-and-removal');
    expect(program).toMatch(/^### Retention and removal$/m);
  });

  it('invents no numbers, vendors or legal text: placeholders stay in place', () => {
    expect(program).toContain('TODO(owner)');
    expect(program).toContain('TODO(counsel)');
    expect(program).toContain('## 9. What I need from you');
  });
});
