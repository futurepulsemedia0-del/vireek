// /data-promise — what a customer can take with them, in which formats, what is not included,
// and what the model-improvement switch controls.
// Export availability statements come from src/lib/dataPromise.ts (backed by the real export lists and tested).
// Model-improvement statements come from src/lib/dataPromise/registry.ts, which scripts/compliance/model-improvement-pledge.test.mjs
// checks against the real SQL and edge code, so this text cannot drift from what the system does.
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { BackButton } from '@/components/ui/BackButton';
import { useSEO } from '@/lib/seo';
import { DATA_PROMISE_SLA, NOT_INCLUDED, SCHEMA_URL, categoryClaims } from '@/lib/dataPromise';
import {
  AFTER_TURN_OFF_TEXT,
  PIPELINES,
  PLEDGE_STATUS,
  SCOPE_TITLES,
  type PipelineScope,
} from '@/lib/dataPromise/registry';

const SCOPE_ORDER: PipelineScope[] = ['cross_account_learning', 'own_account_only', 'separate_program'];

export function DataPromisePage() {
  useSEO({
    title: 'Data promise | Vireek',
    description:
      'What you can export from Vireek, in which open formats, how it is checked, what is not included, and what the model-improvement switch controls.',
    canonical: 'https://vireek.com/data-promise',
  });
  const claims = categoryClaims();
  const available = claims.filter((c) => c.available);
  const later = claims.filter((c) => !c.available);
  const days = DATA_PROMISE_SLA.assistedExportDays;
  const pledgeIsDraft = PLEDGE_STATUS !== 'approved';

  return (
    <>
      <Header />
      <main className="bg-bg-primary pt-24">
        <div className="mx-auto max-w-3xl px-6 pb-16">
          <div className="py-8"><BackButton /></div>
          <h1 className="text-3xl font-bold text-text-primary">Data promise</h1>
          <p className="mt-3 text-text-secondary">
            Your business data belongs to you. Owners and admins can download it themselves, in open formats any tool can read, without asking us.
            Your calls and outcomes are also not used to improve Vireek unless you switch that on.
          </p>

          <section aria-labelledby="dp-what" className="mt-10">
            <h2 id="dp-what" className="text-xl font-semibold text-text-primary">What you get today</h2>
            {available.length === 0 ? (
              <p className="mt-3 text-sm text-text-secondary">The self-serve export is being rolled out. Contact us to request your data.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {available.map((c) => (
                  <li key={c.id} className="rounded-2xl border border-border bg-bg-secondary p-4">
                    <p className="font-medium text-text-primary">{c.label}</p>
                    <p className="mt-1 text-sm text-text-secondary">{c.description}</p>
                  </li>
                ))}
              </ul>
            )}
            {later.length > 0 && (
              <>
                <h3 className="mt-6 text-base font-semibold text-text-primary">Not in the self-serve export yet</h3>
                <ul className="mt-2 list-disc ps-5 text-sm text-text-secondary">
                  {later.map((c) => <li key={c.id}>{c.label}</li>)}
                </ul>
              </>
            )}
            <p className="mt-4 text-sm text-text-secondary">
              This is not a promise that every record we hold about you is included. Some internal and analytics data has not been reviewed for export yet.
            </p>
          </section>

          <section aria-labelledby="dp-format" className="mt-10">
            <h2 id="dp-format" className="text-xl font-semibold text-text-primary">Formats</h2>
            <p className="mt-3 text-sm text-text-secondary">
              The export is an archive of newline-delimited JSON files (NDJSON, one record per line) plus a manifest that lists every file with its row count and SHA-256 checksum.
              Large accounts are exported in resumable parts. Each table’s columns are documented in the{' '}
              <a className="text-accent underline" href={SCHEMA_URL}>machine-readable schema</a>.
            </p>
          </section>

          <section aria-labelledby="dp-not" className="mt-10">
            <h2 id="dp-not" className="text-xl font-semibold text-text-primary">What is not included</h2>
            <ul className="mt-3 list-disc ps-5 text-sm text-text-secondary">{NOT_INCLUDED.map((x) => <li key={x}>{x}</li>)}</ul>
          </section>

          <section aria-labelledby="dp-time" className="mt-10">
            <h2 id="dp-time" className="text-xl font-semibold text-text-primary">How long it takes</h2>
            <p className="mt-3 text-sm text-text-secondary">
              The self-serve export starts when you ask for it and runs in the browser, so the time depends on how much data your account holds.
              {days === null
                ? ' We have not yet published a delivery commitment for exports we prepare for you.'
                : ` If you ask us to prepare the export for you, we deliver it within ${days} calendar days.`}
            </p>
          </section>

          <section aria-labelledby="dp-how" className="mt-10">
            <h2 id="dp-how" className="text-xl font-semibold text-text-primary">How to export</h2>
            <p className="mt-3 text-sm text-text-secondary">
              Signed-in owners and admins can start the export from <Link className="text-accent underline" to="/dashboard/exports">Exports</Link> in the dashboard.
              To ask for a copy of your personal data as an individual, use the <Link className="text-accent underline" to="/data-request">data request form</Link>.
              Other questions: <Link className="text-accent underline" to="/contact">contact us</Link>.
            </p>
          </section>

          <section aria-labelledby="dp-improve" className="mt-14 border-t border-border pt-10">
            <h2 id="dp-improve" className="text-xl font-semibold text-text-primary">Improving Vireek with your data: off unless you turn it on</h2>
            <p className="mt-3 text-sm text-text-secondary">
              Each account has one switch, “Allow Vireek to use my account’s calls and outcomes to improve its models”. It is <strong className="text-text-primary">off by default</strong> and
              only the account owner can change it, in Data governance in the dashboard. This section lists what it controls.
            </p>
            {pledgeIsDraft && (
              <p role="note" className="mt-4 rounded-xl border border-border bg-bg-secondary p-3 text-sm text-text-primary">
                Draft: this section is waiting for legal review and is not yet a binding commitment.
              </p>
            )}
            <ul className="mt-4 list-disc ps-5 text-sm text-text-secondary">
              <li>While it is off, the processes listed under “{SCOPE_TITLES.cross_account_learning}” do not include your account.</li>
              <li>The switch is in addition to every other consent and privacy threshold those processes already have. Turning it on does not override them.</li>
              <li>If the system cannot confirm that the switch is on, it treats it as off.</li>
              <li>Every change is recorded with who made it and when. The record cannot be edited.</li>
              <li>
                Our AI and telephony providers process content on our behalf to produce your results. That is separate from this switch; see our{' '}
                <Link className="text-accent underline" to="/subprocessors">subprocessors</Link>.
              </li>
            </ul>

            {SCOPE_ORDER.map((scope) => {
              const items = PIPELINES.filter((p) => p.scope === scope);
              if (items.length === 0) return null;
              return (
                <div key={scope} className="mt-8">
                  <h3 id={`dp-scope-${scope}`} className="text-base font-semibold text-text-primary">{SCOPE_TITLES[scope]}</h3>
                  <ul aria-labelledby={`dp-scope-${scope}`} className="mt-3 space-y-3">
                    {items.map((p) => (
                      <li key={p.key} className="rounded-2xl border border-border bg-bg-secondary p-4">
                        <p className="font-medium text-text-primary">{p.label}</p>
                        <p className="mt-1 text-sm text-text-secondary"><span className="font-medium text-text-primary">Uses: </span>{p.reads}</p>
                        <p className="mt-1 text-sm text-text-secondary"><span className="font-medium text-text-primary">Produces: </span>{p.produces}</p>
                        {scope === 'cross_account_learning' && (
                          <p className="mt-1 text-sm text-text-secondary">
                            <span className="font-medium text-text-primary">If you turn it off: </span>{AFTER_TURN_OFF_TEXT[p.afterTurnOff]}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}

            <h3 className="mt-8 text-base font-semibold text-text-primary">What this does not cover</h3>
            <ul className="mt-2 list-disc ps-5 text-sm text-text-secondary">
              <li>Aggregates that were already built while the switch was on cannot be taken apart afterwards.</li>
              <li>
                Records we must keep by law, and backups, follow their own retention rules; see{' '}
                <Link className="text-accent underline" to="/data-retention">data retention</Link>.
              </li>
              <li>The separate programs listed above have their own opt-in and are not controlled by this switch.</li>
            </ul>
          </section>
        </div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
