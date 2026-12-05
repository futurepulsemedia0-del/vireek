import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileDown } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { AuditorExportFailure, downloadJson, requestAuditorExport, type AuditorExportError } from '@/lib/auditorExportApi';

const muted = 'text-sm text-text-secondary';

/** Owner-only card on /dashboard/results-plan. The server enforces ownership; this only avoids offering the button needlessly. */
export function AuditorExportCard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!user) return;
    void (async () => {
      const { data } = await supabase.rpc('get_account_owner_id');
      if (alive) setIsOwner(typeof data === 'string' && data === user.id);
    })();
    return () => { alive = false; };
  }, [user]);
  const [recipient, setRecipient] = useState('');
  const [purpose, setPurpose] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<AuditorExportError | null>(null);
  if (!isOwner) return null;

  const messages: Record<AuditorExportError, string> = {
    forbidden: t('auditorExport.err.forbidden', 'Only the account owner can export evidence.'),
    not_configured: t('auditorExport.err.notConfigured', 'Evidence export is not available yet.'),
    rate_limited: t('auditorExport.err.rate', 'Too many exports in the last hour. Please try again later.'),
    too_large: t('auditorExport.err.large', 'The ledger is too large for one file. Contact support to export it in parts.'),
    blocked: t('auditorExport.err.blocked', 'The export was stopped because it could not be de-identified safely. Contact support.'),
    integrity: t('auditorExport.err.integrity', 'The ledger failed its integrity check, so it was not exported. Contact support.'),
    invalid: t('auditorExport.err.invalid', 'Please check the text you entered.'),
    failed: t('auditorExport.err.failed', 'The export failed. Please try again.'),
  };

  const run = async () => {
    setBusy(true); setErr(null); setDone(null);
    try {
      const r = await requestAuditorExport({ recipient: recipient.trim() || undefined, purpose: purpose.trim() || undefined });
      downloadJson(r.filename, r.package);
      setDone(t('auditorExport.done', 'Downloaded {{n}} de-identified entries. Share the file only with the auditor you named.', { n: r.package.manifest.row_count }));
    } catch (e) { setErr(e instanceof AuditorExportFailure ? e.code : 'failed'); } finally { setBusy(false); }
  };

  return (
    <Card interactive={false} className="space-y-3 p-5">
      <h2 className="text-lg font-semibold text-text-primary">{t('auditorExport.title', 'Evidence package for an auditor')}</h2>
      <p className={muted}>{t('auditorExport.body', 'Creates one file from your Proof Ledger with names, phone numbers, free text and internal ids removed. Each request is logged. The auditor can check that nothing was changed or removed since the export.')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm text-text-primary">{t('auditorExport.recipient', 'Who is it for? (optional)')}
          <input className="focus-ring w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm" maxLength={120} value={recipient} onChange={(e) => setRecipient(e.target.value)} autoComplete="off" />
        </label>
        <label className="space-y-1 text-sm text-text-primary">{t('auditorExport.purpose', 'Purpose (optional)')}
          <input className="focus-ring w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm" maxLength={300} value={purpose} onChange={(e) => setPurpose(e.target.value)} autoComplete="off" />
        </label>
      </div>
      <Button size="sm" variant="secondary" onClick={() => void run()} disabled={busy}><FileDown className="h-4 w-4" aria-hidden="true" />{busy ? t('auditorExport.preparing', 'Preparing…') : t('auditorExport.button', 'Export de-identified evidence')}</Button>
      {done && <p role="status" className="text-sm text-text-primary">{done}</p>}
      {err && <p role="alert" className="text-sm text-text-primary">{messages[err]}</p>}
    </Card>
  );
}
