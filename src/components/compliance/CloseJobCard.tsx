import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { fetchQualityGateReport, QUALITY_GATE_LABELS, type QualityGateReport } from '@/lib/jobQualityGate';

/** Checks the server quality gate, then hands off to the job page, where closing is enforced by the database. */
export function CloseJobCard({ jobs, fa }: { jobs: { id: string; label: string }[]; fa: boolean }) {
  const navigate = useNavigate();
  const [jobId, setJobId] = useState('');
  const [report, setReport] = useState<QualityGateReport | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');

  const check = async () => {
    setState('busy');
    try {
      setReport(await fetchQualityGateReport(jobId));
      setState('idle');
    } catch {
      setState('error');
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-border p-4 text-sm text-text-primary">
      <h2 className="font-semibold">{fa ? 'بستن کار' : 'Close a job'}</h2>
      <div className="flex flex-wrap gap-2">
        <select aria-label={fa ? 'کار' : 'Job'} value={jobId} onChange={(e) => { setJobId(e.target.value); setReport(null); setState('idle'); }}
          className="min-h-11 rounded-lg border border-border bg-transparent px-3">
          <option value="">{fa ? 'انتخاب کار' : 'Select a job'}</option>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
        </select>
        <Button variant="primary" disabled={!jobId} loading={state === 'busy'} onClick={() => void check()}>
          {fa ? 'بررسی برای بستن' : 'Check before closing'}
        </Button>
      </div>
      {state === 'error' && <p role="alert">{fa ? 'بررسی انجام نشد.' : 'The check failed.'}</p>}
      {report && !report.ready_to_close && (
        <p role="alert">{fa ? 'کار آماده‌ی بستن نیست: ' : 'Not ready to close: '}{report.gaps.map((g) => QUALITY_GATE_LABELS[g] ?? g).join(', ')}</p>
      )}
      {report && (
        <Button onClick={() => navigate(`/dashboard/jobs/${jobId}`)}>
          {report.ready_to_close ? (fa ? 'آماده است؛ باز کردن کار برای بستن' : 'Ready: open job to close') : fa ? 'باز کردن کار' : 'Open job'}
        </Button>
      )}
    </section>
  );
}
