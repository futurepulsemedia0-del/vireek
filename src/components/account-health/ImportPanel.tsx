import { ImportWizard } from '@/components/imports/ImportWizard';
import { ImportHistory } from '@/components/imports/ImportHistory';
import { requestSurvey } from '@/lib/feedback/events';
import type { ImportJobRecord } from '@/lib/importWizard';

interface Props {
  ownerId: string;
  jobs: ImportJobRecord[] | null;
  loading: boolean;
  errorText: string;
  onRefresh: () => void;
}

/** Reuses the production import flow (mapping, preview, duplicate handling, rollback). */
export function ImportPanel({ ownerId, jobs, loading, errorText, onRefresh }: Props) {
  return (
    <div className="space-y-6">
      <ImportWizard accountOwnerId={ownerId} onFinished={() => { onRefresh(); requestSurvey({ type: 'ces', trigger: 'import_wizard' }); }} />
      <ImportHistory accountOwnerId={ownerId} jobs={jobs ?? []} loading={loading} error={!loading && jobs === null ? errorText : null} onRefresh={onRefresh} />
    </div>
  );
}
