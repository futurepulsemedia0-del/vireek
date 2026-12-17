import { useEffect, useId, useMemo, useState } from 'react';
import { useRescissionT } from '@/i18n/rescissionNamespace';
import {
  NOTICE_METHODS, NOTICE_PLACEHOLDERS, fetchNoticeText, recordNotice, renderNoticeText,
  type NoticeMethod, type NoticeText, type RescissionWindow,
} from '@/lib/rescission';
import { useRescissionErrorText } from './useRescissionErrorText';

const inputClass =
  'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-placeholder';

type Values = Partial<Record<(typeof NOTICE_PLACEHOLDERS)[number], string>>;

interface Props {
  window: RescissionWindow;
  customerName: string | null;
  businessName: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function NoticeDialog({ window: w, customerName, businessName, onClose, onSaved }: Props) {
  const { t, i18n } = useRescissionT();
  const errText = useRescissionErrorText();
  const uid = useId();
  const [text, setText] = useState<NoticeText | null>(null);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'platform_text' | 'owner_supplied'>('owner_supplied');
  const [method, setMethod] = useState<NoticeMethod>('in_person_paper');
  const [copies, setCopies] = useState(1);
  const [deliveredAt, setDeliveredAt] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  const [ack, setAck] = useState(false);
  const [ackRef, setAckRef] = useState('');
  const [formLabel, setFormLabel] = useState('');
  const [note, setNote] = useState('');
  const [values, setValues] = useState<Values>({
    business_name: businessName ?? '', customer_name: customerName ?? '',
    sale_date: w.signed_at.slice(0, 10), deadline_date: w.deadline_date,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const row = await fetchNoticeText(w.jurisdiction, (i18n.language || 'en').slice(0, 2));
        if (!alive) return;
        setText(row);
        if (row) { setSource('platform_text'); setCopies(row.copies_required); }
      } catch (e) {
        if (alive) setError(errText(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [w.jurisdiction, i18n.language, errText]);

  const rendered = useMemo(() => (text && source === 'platform_text' ? renderNoticeText(text.body_template, values) : null), [text, source, values]);
  const needed = useMemo(
    () => (text ? NOTICE_PLACEHOLDERS.filter((p) => new RegExp(`\\{\\{\\s*${p}\\s*\\}\\}`).test(text.body_template)) : []),
    [text],
  );
  const required = source === 'platform_text' && text ? text.copies_required : 1;
  const canSave = !busy && (source === 'owner_supplied' ? formLabel.trim().length >= 3 : rendered?.ok === true);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await recordNotice({
        windowId: w.id, method, copies, deliveredAt: deliveredAt ? new Date(deliveredAt).toISOString() : null,
        acknowledged: ack, ackRef: ackRef.trim() || null, source,
        noticeTextId: source === 'platform_text' ? text!.id : null,
        renderedText: source === 'platform_text' && rendered?.ok ? rendered.text : null,
        formLabel: source === 'owner_supplied' ? formLabel.trim() : null, note: note.trim() || null,
      });
      onSaved(res.complete ? t('result.noticeComplete') : t('result.noticeIncomplete'));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-bg-secondary p-5 sm:rounded-2xl">
        <h2 id={`${uid}-t`} className="text-lg font-semibold text-text-primary">{t('notice.title')}</h2>
        {loading ? <p className="mt-3 text-sm text-text-secondary">{t('loading')}</p> : (
          <div className="mt-4 space-y-4">
            {!text && <p role="note" className="rounded-xl border border-warning/40 bg-warning-subtle p-3 text-sm text-text-primary">{t('notice.noApproved')}</p>}
            {text && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-text-primary">{t('notice.source')}</legend>
                {(['platform_text', 'owner_supplied'] as const).map((s) => (
                  <label key={s} className="flex items-center gap-2 text-sm text-text-primary">
                    <input type="radio" name={`${uid}-src`} checked={source === s} onChange={() => { setSource(s); setCopies(s === 'platform_text' ? text.copies_required : 1); }} />
                    {s === 'platform_text' ? t('notice.sourcePlatform') : t('notice.sourceOwner')}
                  </label>
                ))}
              </fieldset>
            )}
            {source === 'owner_supplied' && (
              <label className="block text-sm text-text-primary">{t('notice.formLabel')}
                <input className={`${inputClass} mt-1`} value={formLabel} maxLength={120} onChange={(e) => setFormLabel(e.target.value)} />
              </label>
            )}
            {source === 'platform_text' && text && (
              <div className="space-y-3">
                <p className="text-sm font-medium text-text-primary">{t('notice.fill')}</p>
                {needed.map((p) => (
                  <label key={p} className="block text-sm text-text-primary">{t(`placeholders.${p}`)}
                    <input className={`${inputClass} mt-1`} value={values[p] ?? ''} maxLength={300} onChange={(e) => setValues((v) => ({ ...v, [p]: e.target.value }))} />
                  </label>
                ))}
                {rendered && !rendered.ok && (
                  <p role="status" className="text-sm text-warning">{t(`render.${rendered.reason}`, { fields: rendered.detail.map((d) => t(`placeholders.${d}`, { defaultValue: d })).join(', ') })}</p>
                )}
                {rendered?.ok && (
                  <div>
                    <p className="text-sm font-medium text-text-primary">{t('notice.preview')}</p>
                    <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-bg-primary p-3 text-xs text-text-secondary">{rendered.text}</pre>
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-text-primary">{t('notice.method')}
                <select className={`${inputClass} mt-1`} value={method} onChange={(e) => setMethod(e.target.value as NoticeMethod)}>
                  {NOTICE_METHODS.map((m) => <option key={m} value={m}>{t(`methods.${m}`)}</option>)}
                </select>
              </label>
              <label className="block text-sm text-text-primary">{t('notice.copies')}
                <input type="number" min={0} max={10} className={`${inputClass} mt-1`} value={copies} onChange={(e) => setCopies(Math.max(0, Math.min(10, Number(e.target.value) || 0)))} />
              </label>
            </div>
            {copies < required && <p role="status" className="text-sm text-warning">{t('notice.copiesShort', { given: copies, required })}</p>}
            <label className="block text-sm text-text-primary">{t('notice.deliveredAt')}
              <input type="datetime-local" className={`${inputClass} mt-1`} value={deliveredAt} onChange={(e) => setDeliveredAt(e.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />{t('notice.acknowledged')}
            </label>
            <label className="block text-sm text-text-primary">{t('notice.ackRef')}
              <input className={`${inputClass} mt-1`} value={ackRef} maxLength={200} onChange={(e) => setAckRef(e.target.value)} />
            </label>
            <label className="block text-sm text-text-primary">{t('notice.note')}
              <textarea className={`${inputClass} mt-1`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="focus-ring min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary">{t('actions.close')}</button>
          <button type="button" disabled={!canSave} onClick={() => void save()} className="focus-ring min-h-[44px] rounded-xl bg-accent px-4 text-sm font-medium text-on-accent disabled:opacity-50">{t('actions.save')}</button>
        </div>
      </div>
    </div>
  );
}
