// Static wiring checks for the design-partner and research staff screens. They do NOT render React (that is
// src/pages/admin/*.test.tsx, which needs the project's dependencies). They prove that the browser code only talks
// to database objects that the migrations really create, that both routes are staff-guarded, and that the pure
// libraries stay free of React and network code.
// Run: node --test scripts/product/staff-ui-wiring.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const migrationsDir = resolve(ROOT, 'supabase/migrations');
const allSql = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(resolve(migrationsDir, f), 'utf8')).join('\n');

const APIS = ['src/lib/designPartnersApi.ts', 'src/lib/researchInsightsApi.ts'];
const LIBS = ['src/lib/designPartners.ts', 'src/lib/researchInsights.ts'];
const UI = [
  'src/pages/admin/DesignPartnersPage.tsx', 'src/pages/admin/ResearchInsightsPage.tsx', 'src/components/staff/StaffTenantPicker.tsx',
  'src/components/staff/DesignPartnerFormPanel.tsx', 'src/components/staff/DesignPartnerFlagsPanel.tsx',
  'src/components/staff/ResearchInsightFormPanel.tsx', 'src/components/staff/ResearchRecruitingTab.tsx',
];
const TESTS = ['src/lib/designPartners.test.ts', 'src/lib/researchInsights.test.ts', 'src/pages/admin/DesignPartnersPage.test.tsx', 'src/pages/admin/ResearchInsightsPage.test.tsx'];

test('every file exists', () => {
  for (const p of [...APIS, ...LIBS, ...UI, ...TESTS]) assert.ok(existsSync(resolve(ROOT, p)), `missing ${p}`);
});

test('every RPC the browser calls is created by a migration, with the parameters the browser sends', () => {
  for (const f of APIS) {
    for (const m of read(f).matchAll(/supabase\.rpc\('([a-z_]+)'(?:,\s*\{([^}]*)\})?/g)) {
      const [, name, args] = m;
      const def = allSql.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(([^)]*)\\)`));
      assert.ok(def, `${f}: rpc ${name} is not defined by any migration`);
      for (const key of (args ?? '').split(',').map((s) => s.split(':')[0].trim()).filter(Boolean)) {
        assert.ok(def[1].includes(key), `${f}: rpc ${name} has no parameter ${key}`);
      }
    }
  }
});

test('every table the browser touches is created by a migration and is RLS-protected', () => {
  const tables = new Set();
  for (const f of APIS) for (const m of read(f).matchAll(/supabase\s*\.from\('([a-z_]+)'\)/g)) tables.add(m[1]);
  assert.ok(tables.has('design_partners') && tables.has('research_insights') && tables.has('research_recruit_consents') && tables.has('feature_flags'));
  for (const t of tables) {
    assert.match(allSql, new RegExp(`CREATE TABLE (IF NOT EXISTS )?(public\\.)?${t}\\b`), `${t} has no CREATE TABLE`);
    assert.match(allSql, new RegExp(`ALTER TABLE (public\\.)?${t} ENABLE ROW LEVEL SECURITY`), `${t} has no RLS`);
  }
});

test('the browser never writes tables that are RPC-only or trigger-only', () => {
  for (const f of APIS) {
    const src = read(f);
    for (const t of ['design_partner_flag_grants', 'design_partner_audit', 'research_audit']) assert.ok(!src.includes(`'${t}'`), `${f} touches ${t} directly`);
    assert.ok(!/from\('feature_flag_overrides'\)/.test(src), `${f} touches feature_flag_overrides directly (must go through the grant RPC)`);
  }
});

test('the API layer never leaks raw database errors and never sends server-owned fields', () => {
  for (const f of APIS) {
    const src = read(f);
    assert.ok(!/throw new Error\(error\.message/.test(src), `${f} rethrows a raw error message`);
    assert.ok(!/throw error\b/.test(src), `${f} rethrows the raw error`);
  }
  const dp = read('src/lib/designPartnersApi.ts');
  assert.match(dp, /alreadyLinked \? rest : \{ \.\.\.rest, tenant_id \}/, 'tenant must not be re-sent once linked');
  const payload = read('src/lib/designPartners.ts').match(/export interface DesignPartnerPayload \{[\s\S]*?\n\}/)[0];
  assert.ok(!/started_on|ended_on/.test(payload), 'server-owned dates must not be in the payload');
  const rs = read('src/lib/researchInsightsApi.ts');
  assert.match(rs, /updateConsent\(id: string, p: Omit<ConsentPayload, 'tenant_id'>\)/, 'consent update must exclude the account');
});

test('the pure libraries have no React, network or storage code', () => {
  for (const f of LIBS) {
    const src = read(f);
    assert.ok(!/^import /m.test(src), `${f} imports something; it must stay dependency-free`);
    assert.ok(!/\b(fetch|localStorage|sessionStorage|document\.|window\.)/.test(src), `${f} touches the browser`);
  }
});

test('the UI is safe: no raw HTML, no storage, no console noise, no direct supabase access', () => {
  for (const f of UI) {
    const src = read(f);
    assert.ok(!/dangerouslySetInnerHTML/.test(src), `${f} uses dangerouslySetInnerHTML`);
    assert.ok(!/localStorage|sessionStorage/.test(src), `${f} uses browser storage`);
    assert.ok(!/console\./.test(src), `${f} logs to the console`);
    assert.ok(!/from '@\/lib\/supabase'/.test(src), `${f} talks to supabase directly (use the API module)`);
  }
});

test('both screens are lazy-loaded and behind StaffRoute', () => {
  const app = read('src/App.tsx');
  for (const [path, comp] of [['/staff/design-partners', 'DesignPartnersPage'], ['/staff/research', 'ResearchInsightsPage']]) {
    assert.match(app, new RegExp(`const ${comp} = lazy\\(\\(\\) => import\\('@/pages/admin/${comp}'\\)`), `${comp} not lazy-imported`);
    assert.match(app, new RegExp(`<Route path="${path}" element=\\{<StaffRoute><${comp} /></StaffRoute>\\} />`), `${path} is not StaffRoute-guarded`);
    assert.ok(read('docs/ROUTES.md').includes(`| \`${path}\` | \`${comp}\` | StaffRoute |`), `${path} missing from docs/ROUTES.md`);
    assert.equal([...app.matchAll(new RegExp(`path="${path}"`, 'g'))].length, 1, `${path} registered more than once`);
  }
});

test('accessibility basics: labelled controls, a real tablist, no clickable divs', () => {
  const page = read('src/pages/admin/ResearchInsightsPage.tsx');
  for (const t of ['role="tablist"', 'role="tab"', 'role="tabpanel"', 'aria-selected', 'aria-controls', 'aria-labelledby', 'onKeyDown', 'tabIndex']) assert.ok(page.includes(t), `tabs missing ${t}`);
  for (const f of UI) {
    const src = read(f);
    assert.ok(!/<div[^>]*onClick/.test(src), `${f} has a clickable div`);
    for (const m of src.matchAll(/<Button[^>]*>\s*<(?:Trash2|Pencil|X)\b[^/]*\/>\s*<\/Button>/g)) assert.ok(/aria-label/.test(m[0]), `${f}: icon-only button without aria-label: ${m[0].slice(0, 80)}`);
  }
});

test('every new page has a page test and every lib has a unit test', () => {
  for (const [src, test_] of [
    ['src/pages/admin/DesignPartnersPage.tsx', 'src/pages/admin/DesignPartnersPage.test.tsx'],
    ['src/pages/admin/ResearchInsightsPage.tsx', 'src/pages/admin/ResearchInsightsPage.test.tsx'],
    ['src/lib/designPartners.ts', 'src/lib/designPartners.test.ts'],
    ['src/lib/researchInsights.ts', 'src/lib/researchInsights.test.ts'],
  ]) assert.ok(existsSync(resolve(ROOT, src)) && existsSync(resolve(ROOT, test_)), `${src} lacks ${test_}`);
});

test('the staff pages appear in the docs that describe them', () => {
  assert.ok(read('docs/product/design-partners.md').includes('/staff/design-partners'));
  assert.ok(read('docs/research/user-research-program.md').includes('/staff/research'));
  assert.ok(read('docs/research/user-research-program.md').includes('20290312000103_research_consents_staff_list.sql'));
});
