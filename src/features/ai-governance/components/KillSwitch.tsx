import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OctagonX, Play } from 'lucide-react';
import { btn, btnDanger, btnPrimary, card, Tag } from '../ui';

interface Props { on: boolean; canUse: boolean; onSet: (on: boolean) => Promise<void> }
export function KillSwitch({ on, canUse, onSet }: Props) {
  const { t } = useTranslation('aigov');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const run = async (next: boolean) => {
    if (busy) return;
    setBusy(true); setErr(false);
    try { await onSet(next); setAsk(false); } catch { setErr(true); } finally { setBusy(false); }
  };
  if (!canUse) return null;
  if (on) {
    return (
      <div className="flex flex-wrap items-center gap-2" role="status">
        <Tag tone="wait">{t('kill.stopped')}</Tag>
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(false)}>
          <Play size={16} strokeWidth={1.5} aria-hidden="true" />{t('kill.resume')}
        </button>
        {err && <span className="text-sm text-[rgb(var(--danger-text))]">{t('kill.error')}</span>}
      </div>
    );
  }
  if (ask) {
    return (
      <div role="alertdialog" aria-labelledby="kill-t" aria-describedby="kill-b" className={card}
        onKeyDown={(e) => { if (e.key === 'Escape') setAsk(false); }}>
        <p id="kill-t" className="font-semibold">{t('kill.confirmTitle')}</p>
        <p id="kill-b" className="my-2 text-sm text-[rgb(var(--text-secondary))]">{t('kill.confirmBody')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" autoFocus className={btnDanger} disabled={busy} onClick={() => run(true)}>{t('kill.confirm')}</button>
          <button type="button" className={btn} onClick={() => setAsk(false)}>{t('kill.keep')}</button>
        </div>
        {err && <p role="alert" className="mt-2 text-sm text-[rgb(var(--danger-text))]">{t('kill.error')}</p>}
      </div>
    );
  }
  return (
    <button type="button" className={btnDanger} onClick={() => setAsk(true)}>
      <OctagonX size={16} strokeWidth={1.5} aria-hidden="true" />{t('kill.stop')}
    </button>
  );
}
