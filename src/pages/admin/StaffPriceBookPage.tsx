// /staff/price-book — Vireek's own plan price book: recorded versions, approval status and a diff view (Vireek employees only).
// Source of truth: supabase/functions/_shared/billing/pricingCatalog.ts. Version ledger: docs/pricing/price-book-history.json.
// Approvals are the existing pricing change-control workflow (staff_pricing_changes_list); this page is READ-ONLY and
// cannot change a price. Policy: docs/pricing/price-book.md. English-only internal console.
import { useEffect, useMemo, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { Header } from '@/components/Header';
import { Card } from '@/components/ui/Card';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { useSEO } from '@/lib/seo';
import { diffPriceBooks, type PriceBookSnapshot } from '../../../supabase/functions/_shared/billing/priceBookSnapshot';
import { IMPACT_LABEL, PRICE_BOOK_HISTORY, currentSnapshot, formatChangeValue, recordStatus } from '@/lib/priceBookView';
import { fetchPricingChanges, type PricingChangeRow } from '@/lib/priceBookApi';

function SEO() {
  useSEO({ title: 'Price book — Staff', description: 'Internal: plan price book versions and diffs.', canonical: 'https://vireek.com/staff/price-book' });
  return null;
}

const SELECT = 'focus-ring min-h-[44px] rounded-xl border border-border bg-bg-primary px-3 text-sm text-text-primary';
type Approvals = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; byRef: Map<string, PricingChangeRow> };

export function StaffPriceBookPage() {
  const versions = PRICE_BOOK_HISTORY.versions;
  const current = useMemo(currentSnapshot, []);
  const status = useMemo(() => recordStatus(versions, current), [versions, current]);
  const [approvals, setApprovals] = useState<Approvals>({ kind: 'loading' });
  const [from, setFrom] = useState<string>(versions.length > 1 ? String(versions.length - 1) : 'none');
  const [to, setTo] = useState<string>('current');

  const load = () => {
    setApprovals({ kind: 'loading' });
    fetchPricingChanges()
      .then((rows) => setApprovals({ kind: 'ready', byRef: new Map(rows.map((r) => [r.change_ref, r])) }))
      .catch(() => setApprovals({ kind: 'error' }));
  };
  useEffect(load, []);

  const pick = (key: string): PriceBookSnapshot | null => (key === 'none' ? null : key === 'current' ? current : versions.find((v) => String(v.version) === key)?.snapshot ?? null);
  const changes = useMemo(() => {
    const after = pick(to);
    return after ? diffPriceBooks(pick(from), after) : [];
  }, [from, to, current, versions]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-20 pt-28 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Plan price book</h1>
            <p className="text-sm text-text-secondary">Read-only. Prices change only through a pricing change record, then a new ledger version (docs/pricing/price-book.md).</p>
          </div>

          <Card padding="sm" interactive={false} role="status">
            {status.inSync ? (
              <p className="text-sm text-success">The live catalog equals recorded version {status.latestVersion}.</p>
            ) : (
              <div className="space-y-1 text-sm">
                <p className="font-medium text-danger">The live catalog differs from {status.latestVersion === null ? 'an empty history' : `recorded version ${status.latestVersion}`}: {status.changes.length} unrecorded change(s).</p>
                <p className="text-text-secondary">Record it before release: approved pricing change, then a ledger entry (node scripts/pricing/price-book.mjs entry).</p>
                {status.noticeReview && <p className="text-warning">It raises a price, reduces an allowance or removes a plan: set notice_required and ask counsel before approving. [COUNSEL]</p>}
              </div>
            )}
          </Card>

          <section aria-labelledby="pb-versions">
            <h2 id="pb-versions" className="mb-2 text-lg font-semibold text-text-primary">Recorded versions</h2>
            {versions.length === 0 ? (
              <EmptyState compact title="No version recorded yet." description="Add the baseline entry to docs/pricing/price-book-history.json." />
            ) : approvals.kind === 'loading' ? (
              <SkeletonCardList count={2} rows={2} />
            ) : (
              <>
                {approvals.kind === 'error' && <EmptyStateError icon={WifiOff} title="Approval status unavailable" description="Versions are shown without their approval record." onRetry={load} />}
                <ul className="space-y-2">
                  {[...versions].reverse().map((v) => {
                    const a = approvals.kind === 'ready' ? approvals.byRef.get(v.change_ref) : undefined;
                    return (
                      <li key={v.version}>
                        <Card padding="sm" interactive={false}>
                          <p className="text-sm text-text-secondary">v{v.version} · {v.change_ref} · hash {v.entry_hash.slice(0, 10)}</p>
                          <p className="text-base text-text-primary">{v.summary}</p>
                          {approvals.kind === 'ready' && (
                            <p className="mt-1 text-sm text-text-secondary">
                              {a ? `${a.status} · effective ${a.effective_date}${a.approved_by_email ? ` · approved by ${a.approved_by_email}` : ''} · grandfathering ${a.grandfathering}` : 'No matching pricing change in the database (the repository ledger is the only record).'}
                            </p>
                          )}
                        </Card>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          <section aria-labelledby="pb-diff">
            <h2 id="pb-diff" className="mb-2 text-lg font-semibold text-text-primary">Diff</h2>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <label htmlFor="pb-from" className="text-sm text-text-secondary">From</label>
              <select id="pb-from" className={SELECT} value={from} onChange={(e) => setFrom(e.target.value)}>
                <option value="none">Nothing (everything is new)</option>
                {versions.map((v) => <option key={v.version} value={String(v.version)}>Version {v.version}</option>)}
                <option value="current">Live catalog</option>
              </select>
              <label htmlFor="pb-to" className="text-sm text-text-secondary">To</label>
              <select id="pb-to" className={SELECT} value={to} onChange={(e) => setTo(e.target.value)}>
                {versions.map((v) => <option key={v.version} value={String(v.version)}>Version {v.version}</option>)}
                <option value="current">Live catalog</option>
              </select>
            </div>
            {changes.length === 0 ? (
              <EmptyState compact title="No differences." />
            ) : (
              <div className="overflow-x-auto" aria-live="polite">
                <table className="w-full text-sm">
                  <caption className="sr-only">Differences between the two selected price book states</caption>
                  <thead><tr className="text-text-secondary"><th scope="col" className="py-1 pe-4 text-start font-medium">Field</th><th scope="col" className="py-1 pe-4 text-start font-medium">Before</th><th scope="col" className="py-1 pe-4 text-start font-medium">After</th><th scope="col" className="py-1 text-start font-medium">Impact</th></tr></thead>
                  <tbody>
                    {changes.map((c) => (
                      <tr key={c.path} className="border-t border-border">
                        <th scope="row" className="py-1 pe-4 text-start font-normal text-text-primary">{c.label}</th>
                        <td className="py-1 pe-4 break-all">{formatChangeValue(c.path, c.before)}</td>
                        <td className="py-1 pe-4 break-all">{formatChangeValue(c.path, c.after)}</td>
                        <td className="py-1">{IMPACT_LABEL[c.impact]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
