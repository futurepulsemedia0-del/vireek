import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Keeps docs/customer-success/ttv.md and expansion.md honest against the migrations and code they describe.
const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const ttv = read('docs/customer-success/ttv.md');
const expansion = read('docs/customer-success/expansion.md');
const ttvMig = read('supabase/migrations/20290305000000_onboarding_ttv.sql');
const expMig = read('supabase/migrations/20290315000000_staff_expansion_candidates.sql');

describe('ttv.md and expansion.md', () => {
  it('have the required playbook sections', () => {
    for (const text of [ttv, expansion]) {
      for (const h of ['## Signal', '## Trigger', '## Owner', '## Actions', '## Success metric']) expect(text).toContain(h);
    }
  });

  it('quote the seeded stall hours that the TTV migration really seeds', () => {
    const rows = [...ttvMig.matchAll(/\('(\w+)',\s+\d,\s+'[^']+',\s+(\d+)\)/g)].map((m) => [m[1], m[2]] as const);
    expect(rows.length).toBe(5);
    for (const [milestone, hours] of rows) expect(ttv, milestone).toMatch(new RegExp(`\`${milestone}\`\\s*\\|\\s*${hours}\\s*\\|`));
  });

  it('name milestones, functions and files that exist', () => {
    for (const n of ['account_ttv_v', 'ttv_evaluate_stalls', 'staff_ttv_overview', 'staff_ttv_alert_ack', 'staff_ttv_config_set']) {
      expect(ttv).toContain(n);
      expect(ttvMig).toContain(n);
    }
    for (const n of ['staff_expansion_candidates', 'plan_usage', 'plan_effective_limit']) expect(expansion).toContain(n);
    expect(expMig).toContain('staff_expansion_candidates');
    for (const p of ['src/components/staff/TtvCard.tsx', 'src/components/staff/ExpansionCandidatesPanel.tsx', 'src/lib/pricing.ts', 'docs/USAGE_ALERTS.md', 'docs/ENTITLEMENTS.md']) {
      expect(existsSync(join(root, p)), p).toBe(true);
    }
  });

  it('keep the expansion default threshold equal to the owner alert level and never invent copy', () => {
    expect(read('docs/USAGE_ALERTS.md')).toContain('used*100 >= included*80');
    expect(read('src/lib/expansionCandidates.ts')).toContain('EXPANSION_DEFAULT_THRESHOLD_PCT = 80');
    expect(expansion).toContain('TODO(owner)');
    expect(ttv).toContain('TODO(owner)');
  });
});
