import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { JhaForm } from '@/components/safety/mgmt/JhaForm';

/** Technician mobile page: job hazard analysis for one job. Route: /tech/job/:jobId/jha */
export function TechnicianJhaPage() {
  const { jobId } = useParams<{ jobId: string }>();
  return (
    <div className="min-h-screen bg-bg-primary pb-24">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-bg-primary/95 px-4 py-4 backdrop-blur">
        <Link to={jobId ? `/tech/job/${jobId}` : '/tech/today'} aria-label="Back to the job" className="focus-ring rounded-lg p-1"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></Link>
        <h1 className="font-semibold text-text-primary">Hazard analysis</h1>
      </header>
      <main className="mx-auto max-w-xl space-y-4 p-4">
        {jobId ? <JhaForm jobId={jobId} /> : <p role="alert" className="text-sm text-danger">No job selected.</p>}
      </main>
    </div>
  );
}
