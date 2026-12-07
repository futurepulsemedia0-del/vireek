/**
 * Public Voice Benchmark — /benchmarks/voice (no auth).
 * Every number on this page comes from a stored, published run of the reproducible harness
 * (voice_benchmark_runs). Nothing is hard-coded: with no published run the page says so.
 */

import { useCallback, useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { useSEO } from '@/lib/seo';
import {
  METHOD, BASIS_LABEL, fetchPublicRuns, fmtDate, isPublished, metricRows, shortHash,
  type PublicRun, type PublishedRun, type RetractedRun,
} from '@/lib/voiceBenchmark';

const METRIC_DEFS: [string, keyof typeof METHOD.definitions][] = [
  ['Answer accuracy', 'answer_accuracy'], ['Booking success', 'booking_success'], ['Price accuracy', 'price_accuracy'],
  ['Response latency', 'latency_ms'], ['Word error rate', 'wer'],
];

function RunCard({ run }: { run: PublishedRun }) {
  const rows = metricRows(run.metrics);
  const titleId = `run-${run.id}`;
  return (
    <Card interactive={false} padding="md" aria-labelledby={titleId} role="group">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={titleId} className="text-lg font-semibold text-text-primary">Agent version {run.agent_version}</h3>
        <p className="text-sm text-text-secondary">Measured <time dateTime={run.measured_at}>{fmtDate(run.measured_at)}</time></p>
      </div>
      <p className="mt-1 text-sm text-text-secondary">
        Labeled dataset {run.dataset_version} · {BASIS_LABEL[run.latency_basis] ?? run.latency_basis}
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">Measured results for agent version {run.agent_version} on dataset {run.dataset_version}</caption>
          <thead>
            <tr className="border-b border-border text-text-secondary">
              <th scope="col" className="py-2 pr-4 font-medium">Metric</th>
              <th scope="col" className="py-2 pr-4 font-medium">Result</th>
              <th scope="col" className="py-2 pr-4 font-medium">Sample</th>
              <th scope="col" className="py-2 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-border/60 align-top">
                <th scope="row" className="py-3 pr-4 font-medium text-text-primary">{r.label}</th>
                <td className="py-3 pr-4 text-text-primary">
                  <span className={r.measured ? 'font-semibold' : 'text-text-secondary'}>{r.result}</span>
                  {r.detail && <span className="block text-xs text-text-secondary">{r.detail}</span>}
                </td>
                <td className="py-3 pr-4 text-text-secondary">{r.sample}</td>
                <td className="py-3 text-text-secondary">{r.notes.length ? r.notes.join(' ') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-1 font-mono text-xs text-text-secondary sm:grid-cols-2">
        <div className="flex gap-2"><dt>dataset sha256</dt><dd title={run.dataset_sha256}>{shortHash(run.dataset_sha256)}</dd></div>
        <div className="flex gap-2"><dt>results sha256</dt><dd title={run.results_sha256}>{shortHash(run.results_sha256)}</dd></div>
        <div className="flex gap-2"><dt>harness</dt><dd>v{run.harness_version}</dd></div>
        <div className="flex gap-2"><dt>commit</dt><dd>{run.git_commit ? run.git_commit.slice(0, 10) : '—'}</dd></div>
      </dl>
      {run.ovb_run_id && (
        <p className="mt-3 text-sm text-text-secondary">
          This run is also listed in the <a className="focus-ring rounded text-accent underline" href="/open-voice-benchmark">Open Voice Benchmark</a>.
        </p>
      )}
    </Card>
  );
}

function RetractedCard({ run }: { run: RetractedRun }) {
  return (
    <Card interactive={false} padding="md" role="group" aria-label={`Retracted run, agent version ${run.agent_version}`}>
      <h3 className="text-lg font-semibold text-text-primary">Agent version {run.agent_version} — retracted</h3>
      <p className="mt-1 text-sm text-text-secondary">
        Measured {fmtDate(run.measured_at)} on dataset {run.dataset_version}. Retracted {fmtDate(run.retracted_at)}. Its numbers are no longer shown.
      </p>
      <p className="mt-2 text-sm text-text-primary"><span className="font-medium">Reason: </span>{run.retraction_reason}</p>
    </Card>
  );
}

export function VoiceBenchmarksPage() {
  useSEO({
    title: 'Voice Benchmark: measured accuracy, booking, pricing, latency and WER | Vireek',
    description: 'Measured results for the Vireek AI receptionist on a labeled set: answer accuracy, booking success, price accuracy, response latency and word error rate, with method, dataset version and date for every run.',
    canonical: 'https://vireek.com/benchmarks/voice',
  });
  const [runs, setRuns] = useState<PublicRun[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    setRuns(null);
    fetchPublicRuns().then(setRuns).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const latestPublished = runs?.find(isPublished);
  const rules = latestPublished?.method.rules?.length ? latestPublished.method.rules : [...METHOD.rules];

  return (
    <>
      <Header />
      <main className="bg-bg-primary pt-24">
        <div className="mx-auto max-w-5xl space-y-10 px-6 pb-20">
          <header className="max-w-3xl space-y-3 pt-8">
            <p className="text-sm font-medium text-accent">Voice benchmark</p>
            <h1 className="text-3xl font-bold text-text-primary sm:text-4xl">Measured, not claimed</h1>
            <p className="text-text-secondary">
              Every figure on this page comes from a stored run of the same scoring harness on a labeled set. Each run shows its method,
              dataset version and date. If something was not measured, it says so instead of showing a number.
            </p>
          </header>

          <section aria-labelledby="runs-h" className="space-y-4">
            <h2 id="runs-h" className="text-xl font-semibold text-text-primary">Published runs</h2>
            {!runs && !failed && <div role="status" aria-live="polite"><span className="sr-only">Loading runs</span><Skeleton className="h-64 w-full rounded-2xl" /></div>}
            {failed && <EmptyState variant="load-failed" icon={BarChart3} title="We couldn't load the runs right now" description="Please try again shortly." onRetry={load} />}
            {runs && runs.length === 0 && (
              <EmptyState icon={BarChart3} title="No measured runs have been published yet" description="Results appear here only after a run on a labeled dataset has been measured, checked and published. Until then there are no numbers to show." />
            )}
            {runs && runs.length > 0 && (
              <div className="space-y-4">
                {runs.map((r) => (isPublished(r) ? <RunCard key={r.id} run={r} /> : <RetractedCard key={r.id} run={r} />))}
              </div>
            )}
          </section>

          <section aria-labelledby="def-h" className="space-y-4">
            <h2 id="def-h" className="text-xl font-semibold text-text-primary">What each metric means</h2>
            <dl className="space-y-4">
              {METRIC_DEFS.map(([label, key]) => (
                <div key={key}>
                  <dt className="font-medium text-text-primary">{label}</dt>
                  <dd className="mt-1 max-w-3xl text-sm text-text-secondary">{(latestPublished?.method.definitions?.[key]) ?? METHOD.definitions[key]}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="rules-h" className="space-y-3">
            <h2 id="rules-h" className="text-xl font-semibold text-text-primary">Ground rules</h2>
            <ul className="max-w-3xl list-disc space-y-1 pl-5 text-sm text-text-secondary">
              {rules.map((r) => <li key={r}>{r}</li>)}
            </ul>
            <p className="max-w-3xl text-sm text-text-secondary">
              Each run records the dataset version and its hash, the hash of the results file, the harness version and the code commit, so a
              published result can be re-derived from the same inputs. A published run is never edited; if it turns out to be wrong it is retracted and the reason is shown.
            </p>
          </section>
        </div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
