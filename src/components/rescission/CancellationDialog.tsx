import { useId, useState } from 'react';
import { useRescissionT } from '@/i18n/rescissionNamespace';
import { CANCEL_METHODS, recordCancellation, type CancelMethod, type RescissionWindow } from '@/lib/rescission';
import { useRescissionErrorText } from './useRescissionErrorText';

const inputClass = 'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const STAFF_METHODS = CANCEL_METHODS.filter((m) => m !== 'customer_link');

export function CancellationDialog({ window: w, onClose, onSaved }: { window: RescissionWindow; onClose: () => void; onSaved: (msg: string) => void }) {
  const { t } = useRescissionT();
  const errText = useRescissionErrorText();
  const uid = useId();
  const [sentAt, setSentAt] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  const [method, setMethod] = useState<CancelMethod>('mail');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentMs = new Date(sentAt).getTime();
  const late = Number.isFinite(sentMs) && sentMs >= Date.parse(w.closes_at) && w.notice_delivered_at !== null && !w.notice_late;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await recordCancellation(w.id, new Date(sentAt).toISOString(), method, note.trim() || null);
      onSaved(t(`result.${res.result}`));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-2xl border border-border bg-bg-secondary p-5 sm:rounded-2xl">
        <h2 id={`${uid}-t`} className="text-lg font-semibold text-text-primary">{t('cancel.title')}</h2>
        <div className="mt-4 space-y-3">
          <label className="block text-sm text-text-primary">{t('cancel.sentAt')}
            <input type="datetime-local" className={`${inputClass} mt-1`} value={sentAt} onChange={(e) => setSentAt(e.target.value)} />
          </label>
          {late && <p role="status" className="text-sm text-warning">{t('cancel.lateWarning')}</p>}
          <label className="block text-sm text-text-primary">{t('cancel.method')}
            <select className={`${inputClass} mt-1`} value={method} onChange={(e) => setMethod(e.target.value as CancelMethod)}>
              {STAFF_METHODS.map((m) => <option key={m} value={m}>{t(`methods.${m}`)}</option>)}
            </select>
          </label>
          <label className="block text-sm text-text-primary">{t('cancel.note')}
            <textarea className={`${inputClass} mt-1`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="focus-ring min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary">{t('actions.close')}</button>
          <button type="button" disabled={busy || !Number.isFinite(sentMs)} onClick={() => void save()} className="focus-ring min-h-[44px] rounded-xl bg-accent px-4 text-sm font-medium text-on-accent disabled:opacity-50">{t('actions.save')}</button>
        </div>
      </div>
    </div>
  );
}
