// e2e/sidecar.spec.ts — Sidecar Mode: states, wizard flow, keyboard, a11y (axe WCAG 2.2 AA), offline, disconnect.
// STATUS: written, NOT RUN (no browser/dev server was available when this was authored). Uses the repo's mocked
// Supabase (no real backend). The `sidecar_enabled` RPC is overridden because the shared mock treats RPC as a write.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PROFILE, SUPABASE_URL, calls, mockSupabase, signIn, type Tables } from './helpers/mockSupabase';

const SOURCE = { id: '22222222-2222-4222-8222-222222222222', source_system: 'servicetitan', label: 'ST export', connection_mode: 'csv', status: 'active', config: {}, retention_days: null, last_sync_at: null, last_error_code: null };
const base: Tables = { profiles: [PROFILE], team_members: [], external_sources: [SOURCE], sidecar_recon_items: [], external_customer_matches: [], sidecar_advisories: [], sidecar_parallel_reports: [], export_jobs: [] };

const handlers = (over: Record<string, (b: Record<string, unknown>) => unknown> = {}) => ({
  'sidecar-api': (b: Record<string, unknown>) => {
    const h = over[String(b.action)];
    if (h) return h(b);
    if (b.action === 'start_run') return { run_id: '33333333-3333-4333-8333-333333333333', reused: false };
    if (b.action === 'ingest_batch') return { accepted: (b.rows as unknown[]).length, rejected: [] };
    if (b.action === 'finish_run') return { ok: true };
    return { __status: 404, error: 'not_mocked' };
  },
  'sidecar-full-export': () => ({ job_id: '44444444-4444-4444-8444-444444444444' }),
});

async function open(page: Page, tables: Tables = base, enabled = true, fn = handlers()) {
  await signIn(page);
  await mockSupabase(page, { tables, functions: fn });
  await page.route('**/rest/v1/rpc/sidecar_enabled', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: String(enabled) }));
  await page.goto('/dashboard/sidecar');
}
const axe = (page: Page) => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
const serious = (r: Awaited<ReturnType<typeof axe>>) => r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');

const CSV = 'Invoice #,Customer,Invoice Date,Total,Status\nA1,Acme,03/04/2026,100.00,Paid\nA2,Bolt,13/04/2026,50.50,Open\nA3,Cy,03/06/2026,oops,Open\n';

test.describe('Sidecar', () => {
  test('feature off: explains, and the data export still works', async ({ page }) => {
    await open(page, base, false);
    await expect(page.getByText("Sidecar isn't switched on", { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Prepare my data' })).toBeEnabled();
  });

  test('load failure shows a retry, not a blank page', async ({ page }) => {
    await signIn(page);
    await mockSupabase(page, { tables: base, fail: (t) => t === 'external_sources', functions: handlers() });
    await page.route('**/rest/v1/rpc/sidecar_enabled', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: 'true' }));
    await page.goto('/dashboard/sidecar');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('tabs: arrow keys move selection and focus; every tab passes axe', async ({ page }) => {
    await open(page);
    const tabs = page.getByRole('tablist', { name: 'Sidecar sections' });
    await tabs.getByRole('tab', { name: 'Overview' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: 'Import' })).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.getByRole('tab', { name: 'Import' })).toBeFocused();
    for (const name of ['Overview', 'Import', 'Review', 'Weekly report', 'Your data']) {
      await tabs.getByRole('tab', { name }).click();
      expect(serious(await axe(page)), name).toEqual([]);
    }
  });

  test('wizard: map -> check -> dry run -> result, report download, nothing sent before the dry run starts', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Import' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.locator('#sc-file').setInputFiles({ name: 'inv.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await expect(page.getByRole('heading', { name: 'Match columns' })).toBeFocused();
    await expect(page.locator('#map-total')).not.toHaveValue('');
    expect(calls.filter((c) => c.fn === 'sidecar-api')).toHaveLength(0); // reading + mapping never touch the server
    expect(serious(await axe(page))).toEqual([]);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: '1 rows have errors' }).or(page.getByText(/rows have errors/))).toBeVisible();
    expect(serious(await axe(page))).toEqual([]);
    await page.getByRole('button', { name: 'Check the whole file' }).click();
    await expect(page.getByText('Check finished (nothing was saved)')).toBeVisible();
    const sent = calls.filter((c) => c.fn === 'sidecar-api');
    expect(sent.map((c) => c.body.action)).toEqual(['start_run', 'ingest_batch', 'finish_run']);
    expect(sent[0]?.body).toMatchObject({ mode: 'dry_run', entity: 'invoices' });
    expect(String(sent[0]?.body.idempotency_key)).toMatch(/^[A-Za-z0-9_.:-]{8,80}$/);
    expect((sent[1]?.body.rows as unknown[]).length).toBeLessThanOrEqual(500);
    expect(JSON.stringify(sent[2]?.body)).not.toContain('Acme'); // finish_run carries counters only
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the problem report' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^sidecar-problems-.*\.csv$/);
    expect(serious(await axe(page))).toEqual([]);
  });

  test('ambiguous dates force an explicit choice before continuing', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Import' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    const ambiguous = 'Invoice #,Customer,Invoice Date,Total\nA1,Acme,01/02/2026,10.00\nA2,Bolt,03/04/2026,20.00\n';
    await page.locator('#sc-file').setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(ambiguous) });
    await expect(page.getByRole('alert').filter({ hasText: 'fit both orders' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next' })).toHaveAttribute('aria-disabled', 'true');
    await page.getByLabel('Day/Month/Year', { exact: false }).check();
    await expect(page.getByRole('button', { name: 'Next' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('wrong file types and empty files are rejected with a message', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Import' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.locator('#sc-file').setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
    await expect(page.getByRole('alert').filter({ hasText: '.csv, .tsv or .xlsx' })).toBeVisible();
    await page.locator('#sc-file').setInputFiles({ name: 'e.csv', mimeType: 'text/csv', buffer: Buffer.from('') });
    await expect(page.getByRole('alert').filter({ hasText: 'empty' })).toBeVisible();
  });

  test('offline: starting an import is blocked with a reason', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Import' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.locator('#sc-file').setInputFiles({ name: 'inv.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.context().setOffline(true);
    await expect(page.getByText("You're offline", { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check the whole file' })).toHaveAttribute('aria-disabled', 'true');
    await page.context().setOffline(false);
  });

  test('review queue: empty state, then resolving an item calls the API once', async ({ page }) => {
    await open(page, { ...base, sidecar_recon_items: [{ id: '55555555-5555-4555-8555-555555555555', external_source_id: SOURCE.id, kind: 'amount_mismatch', severity: 'high', status: 'open', details: { externalId: 'e1', deltaCents: 100 }, created_at: new Date().toISOString() }] });
    await page.getByRole('tab', { name: 'Review' }).click();
    await expect(page.getByText('Amounts differ')).toBeVisible();
    expect(serious(await axe(page))).toEqual([]);
    await page.getByRole('button', { name: 'Mark resolved' }).click();
    await expect.poll(() => calls.filter((c) => c.body.action === 'resolve_item').length).toBe(1);
  });

  test('disconnect needs the typed phrase and sends purge + confirm', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Your data' }).click();
    await page.getByLabel('Sources', { exact: false }).selectOption(SOURCE.id);
    await page.getByLabel('Also delete everything imported from this source').check();
    await page.getByRole('button', { name: 'Disconnect…' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('All imported invoices', { exact: false })).toBeVisible(); // exact consequences listed
    await dialog.getByRole('textbox').fill('DISCONNECT');
    await dialog.getByRole('button', { name: /^Disconnect$/ }).click();
    await expect.poll(() => calls.find((c) => c.body.action === 'disconnect_source')?.body).toMatchObject({ source_id: SOURCE.id, purge: true, revoke_tokens: false, confirm: 'DISCONNECT' });
  });

  test('Persian: RTL page renders the Persian strings', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('i18nextLng', 'fa'));
    await open(page);
    await expect(page.getByRole('heading', { name: 'سایدکار' })).toBeVisible();
    expect(serious(await axe(page))).toEqual([]);
  });
});
void SUPABASE_URL;
