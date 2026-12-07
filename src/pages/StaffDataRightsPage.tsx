/**
 * Staff — /staff/data-rights
 * Per-account data-rights ledger: terms versions accepted, opt-in/opt-out of each data programme with timestamps,
 * and which data uses are permitted right now. Read-only: consent can only be changed by the account owner in the product.
 * Every lookup is audit-logged on the viewed account. English only (staff tool, like StaffLegalTermsPage).
 * No legal wording is shown here beyond the descriptive labels; the draft clauses live in docs/state-of-calls/TOS_DPA_DRAFT_CLAUSES.md.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { formatDateTime } from '@/lib/format';
import { dataRightsErrorMessage, flowReasonLabel, isForbiddenError, statusLabel, usageSentence, type DataRightsSummary, type DataRightsView } from '@/lib/dataRights';
import { fetchAccountDataRights, fetchDataRightsSummary } from '@/lib/dataRightsApi';

const field = 'focus-ring mt-1 w-full rounded-control border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const label = 'block text-xs font-medium text-text-secondary';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-bg-secondary p-6">
      <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
      {hint && <p className="mt-1 text-xs text-text-secondary">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function StaffDataRightsPage() {
  const [query, setQuery] = useState('');
  const [summary, setSummary] = useState<DataRightsSummary | null>(null);
  const [view, setView] = useState<DataRightsView | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    void fetchDataRightsSummary().then(setSummary).catch((e) => { if (isForbiddenError(e)) setForbidden(true); });
  }, []);

  const lookup = async () => {
    const q = query.trim();
    if (q === '' || busy) return setErr(q === '' ? 'Enter an account id or an email.' : null);
    setBusy(true);
    setErr(null);
    try {
      setView(await fetchAccountDataRights(UUID.test(q) ? { accountId: q } : { email: q }));
    } catch (e) {
      setView(null);
      setErr(dataRightsErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (forbidden) {
    return <DashboardLayout><p role="alert" className="m-6 rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">Staff access is required.</p></DashboardLayout>;
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <header>
          <h1 className="text-xl font-semibold text-text-primary">Customer data rights</h1>
          <p className="text-sm text-text-secondary">What each account has agreed to and which of its data may be used. Read-only: only the account owner can change consent. Each lookup is audit-logged on that account.</p>
        </header>

        {summary && (
          <dl className="grid gap-3 sm:grid-cols-4" aria-label="Platform summary">
            {([['Opted in (aggregate statistics)', summary.reportGranted], ['Opted out', summary.reportRevoked], ['Opt-ins, last 30 days', summary.reportOptIns30d], ['Opt-outs, last 30 days', summary.reportOptOuts30d]] as const).map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-border bg-bg-secondary p-4"><dt className="text-xs text-text-secondary">{k}</dt><dd className="mt-1 text-xl font-semibold text-text-primary">{v}</dd></div>
            ))}
          </dl>
        )}

        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <label htmlFor="dr-q" className={label}>Account id or email</label>
            <input id="dr-q" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void lookup(); }} className={field} dir="ltr" />
          </div>
          <Button onClick={() => void lookup()} loading={busy} loadingLabel="Loading…">Look up</Button>
        </div>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}

        {view && (
          <>
            <p className="text-sm text-text-secondary">
              Account <span className="font-mono text-text-primary" dir="ltr">{view.accountId}</span>{view.email ? ` · ${view.email}` : ''} · generated {formatDateTime(view.generatedAt)}
              {view.pendingDeletion && <strong className="ms-2 text-danger">Account deletion pending: excluded from aggregate builds.</strong>}
            </p>

            <Section title="Data uses permitted today" hint="Evaluated live by the same checks the aggregate builders use, so this is what the next build will do.">
              <ul className="space-y-4">
                {view.programmes.map((p) => (
                  <li key={p.key} className="rounded-xl border border-border bg-bg-primary p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-text-primary">{p.label}</p>
                      <span className="rounded-full border border-border bg-bg-tertiary px-2 py-0.5 text-xs font-medium text-text-primary">{statusLabel(p.status)}</span>
                    </div>
                    <p className="mt-1 text-sm text-text-secondary">{usageSentence(p)}</p>
                    <p className="mt-1 text-xs text-text-secondary">
                      {p.termsVersion ? `Terms version ${p.termsVersion}. ` : ''}{p.grantedAt ? `Opted in ${formatDateTime(p.grantedAt)}. ` : ''}{p.revokedAt ? `Opted out ${formatDateTime(p.revokedAt)}.` : ''}
                    </p>
                    {p.events.length > 0 && (
                      <ol className="mt-2 space-y-1 text-xs text-text-secondary" aria-label={`Consent ledger for ${p.label}`}>
                        {p.events.map((e, i) => <li key={i}>{formatDateTime(e.at)} · {e.action === 'granted' ? 'opted in' : 'opted out'}{e.termsVersion ? ` (terms ${e.termsVersion})` : ''}{e.actorEmail ? ` · ${e.actorEmail}` : ''}</li>)}
                      </ol>
                    )}
                  </li>
                ))}
              </ul>
            </Section>

            <Section title="Cross-tenant flows" hint="Each platform pipeline that reads many accounts, and whether this account is allowed into it right now.">
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[640px] text-sm">
                  <caption className="sr-only">Cross-tenant flows for this account</caption>
                  <thead><tr className="border-b border-border text-xs text-text-secondary">{['Flow', 'Permitted', 'Why'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {view.flows.map((f) => (
                      <tr key={f.flowKey} className="border-b border-border last:border-0 align-top">
                        <td className="px-3 py-2"><span className="font-mono text-text-primary" dir="ltr">{f.flowKey}</span><br /><span className="text-xs text-text-secondary">{f.description}</span></td>
                        <td className="px-3 py-2 text-text-primary">{f.permitted ? 'Yes' : 'No'}</td>
                        <td className="px-3 py-2 text-text-secondary">{flowReasonLabel(f.reason)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-text-secondary">Other opt-in flags kept in separate tables (failure atlas, evidence marketplace, outcome learning, voice pooled priors) are not shown here yet. See docs/compliance/data-rights-ledger.md.</p>
            </Section>

            <Section title="Terms accepted" hint="Latest accepted version per document against the latest published version, then every recorded acceptance.">
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[560px] text-sm">
                  <caption className="sr-only">Terms versions accepted by this account</caption>
                  <thead><tr className="border-b border-border text-xs text-text-secondary">{['Document', 'Accepted version', 'Latest published', 'When', 'Up to date'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {view.byDocument.length === 0 && <tr><td colSpan={5} className="px-3 py-3 text-text-secondary">No published documents.</td></tr>}
                    {view.byDocument.map((d) => (
                      <tr key={d.docKey} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 font-mono text-text-primary" dir="ltr">{d.docKey}</td>
                        <td className="px-3 py-2 text-text-primary">{d.acceptedVersion ?? 'none'}</td>
                        <td className="px-3 py-2 text-text-primary">{d.latestPublished}</td>
                        <td className="px-3 py-2 text-text-secondary">{d.acceptedAt ? formatDateTime(d.acceptedAt) : '—'}</td>
                        <td className="px-3 py-2 text-text-primary">{d.upToDate ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {view.acceptances.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-text-secondary">
                  {view.acceptances.map((a) => <li key={a.id}>{formatDateTime(a.acceptedAt)} · {a.docKey} v{a.version} · {a.source}{a.acceptedByEmail ? ` · ${a.acceptedByEmail}${a.byOwner ? '' : ' (not the owner)'}` : ''}</li>)}
                </ul>
              )}
            </Section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
