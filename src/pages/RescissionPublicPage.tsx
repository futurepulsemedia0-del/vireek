/**
 * Public cancellation page — /cancel-contract?t=<token>
 * No session. The single-purpose token in the link is the credential. Opening the page changes nothing;
 * only the button sends the cancellation (so link scanners and previews cannot cancel a contract).
 * TODO(counsel): approved customer-facing wording.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRescissionT } from '@/i18n/rescissionNamespace';
import { publicCancel, publicView, type PublicView } from '@/lib/rescission';

type Outcome = 'cancelled' | 'late_recorded' | 'already_cancelled' | 'not_applicable' | 'expired' | 'invalid' | 'error';

export function RescissionPublicPage() {
  const { t, i18n } = useRescissionT();
  const [params] = useSearchParams();
  const token = params.get('t') ?? '';
  const [view, setView] = useState<PublicView | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    let alive = true;
    void publicView(token).then((v) => { if (alive) setView(v); });
    return () => { alive = false; };
  }, [token]);

  async function confirm() {
    setBusy(true);
    setOutcome(await publicCancel(token));
    setBusy(false);
  }

  const date = view?.deadline_date ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(new Date(`${view.deadline_date}T12:00:00`)) : '';
  const done: Record<string, string> = {
    cancelled: t('public.done'), late_recorded: t('public.late'), already_cancelled: t('public.already'),
    not_applicable: t('public.notApplicable'), expired: t('public.expired'), invalid: t('public.invalid'), error: t('public.error'),
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 bg-bg-primary p-6">
      <h1 className="text-2xl font-bold text-text-primary">{t('public.title')}</h1>
      {view === null ? <p className="text-text-secondary" role="status">{t('public.loading')}</p>
        : !view.valid ? <p role="alert" className="text-text-primary">{view.reason === 'expired' ? t('public.expired') : t('public.invalid')}</p>
        : outcome && outcome !== 'error' ? <p role="status" className="rounded-xl bg-bg-secondary p-4 text-text-primary">{done[outcome]}</p>
        : view.already_cancelled ? <p role="status" className="text-text-primary">{t('public.already')}</p>
        : (
          <>
            <p className="text-text-primary">{view.business_name ? t('public.intro', { business: view.business_name }) : t('public.introNoName')}</p>
            <p className="text-sm text-text-secondary">{t('public.deadline', { date })}</p>
            {outcome === 'error' && <p role="alert" className="text-sm text-danger">{done.error}</p>}
            <button type="button" disabled={busy} onClick={() => void confirm()}
              className="focus-ring min-h-[48px] rounded-xl bg-danger px-5 text-base font-semibold text-on-danger disabled:opacity-60">
              {busy ? t('public.working') : t('public.confirm')}
            </button>
          </>
        )}
    </main>
  );
}
