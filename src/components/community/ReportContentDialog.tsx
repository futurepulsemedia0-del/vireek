/**
 * Report-abuse dialog + trigger button for community threads and replies.
 * The dialog is presentational: the caller supplies onSubmit (see CommunityThreadPage).
 */

import { useEffect, useState } from 'react';
import { Flag, X } from 'lucide-react';
import { useFocusTrap, useEscapeToClose } from '@/lib/a11y/focusTrap';
import { MAX_REPORT_DETAILS, REPORT_REASONS, validateReport } from '@/lib/communityModeration';

export function ReportButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="focus-ring inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-accent"
    >
      <Flag size={12} aria-hidden="true" /> Report
    </button>
  );
}

export function ReportContentDialog({
  open,
  subject,
  onSubmit,
  onClose,
}: {
  open: boolean;
  /** Short human label, e.g. "this question" / "this reply". */
  subject: string;
  onSubmit: (reason: string, details: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const dialogRef = useFocusTrap(open);
  useEscapeToClose(open, onClose);

  useEffect(() => {
    if (!open) {
      setReason('');
      setDetails('');
      setError(null);
      setSending(false);
    }
  }, [open]);

  if (!open) return null;

  const submit = async () => {
    if (sending) return;
    const problem = validateReport(reason, details);
    if (problem) {
      setError(problem);
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSubmit(reason, details.trim());
    } catch {
      setError('We could not send your report. Please try again.');
      setSending(false);
    }
  };

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-[110] bg-overlay/40 backdrop-blur-sm" />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-dialog-title"
        className="fixed left-1/2 top-1/2 z-[120] max-h-[90vh] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-bg-secondary p-5 shadow-card-hover dark:shadow-card-hover-dark"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="report-dialog-title" className="text-base font-semibold text-text-primary">Report {subject}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="focus-ring rounded-lg p-1 text-text-secondary hover:text-text-primary">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1 text-xs text-text-secondary">A Vireek moderator will review it. The author is not told who reported.</p>

        <fieldset className="mt-4">
          <legend className="mb-2 text-xs font-medium text-text-secondary">What is wrong?</legend>
          <div className="space-y-1.5">
            {REPORT_REASONS.map((r) => (
              <label key={r.value} className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm text-text-primary">
                <input type="radio" name="report-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} />
                {r.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label htmlFor="report-details" className="mt-4 block text-xs font-medium text-text-secondary">Details (optional)</label>
        <textarea
          id="report-details"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          maxLength={MAX_REPORT_DETAILS}
          rows={3}
          className="focus-ring mt-1 w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary"
        />

        {error && <p role="alert" className="mt-2 text-xs font-medium text-danger">{error}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="focus-ring rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary">Cancel</button>
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="focus-ring rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-40"
          >
            {sending ? 'Sending…' : 'Send report'}
          </button>
        </div>
      </div>
    </>
  );
}
