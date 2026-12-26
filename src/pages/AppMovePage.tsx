import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useHostmoveT } from '@/i18n/hostmoveNamespace';
import { ENABLED_HOSTS } from '@/lib/appOrigin';
import { MOVE_ANYWAY_KEY, countPendingChanges, setApexHold } from '@/lib/hostHandoff';
import { APP_HOST, isApexHost } from '@/lib/hosts';
import { getPushState, unsubscribeFromPush } from '@/lib/push';

type State = { kind: 'checking' } | { kind: 'failed' } | { kind: 'ready' } | { kind: 'pending'; total: number };
type Push = 'none' | 'on' | 'off' | 'failed';

/**
 * vireek.com/app-move — never redirected. Shows what this browser still holds for the old address before the person
 * leaves it: unsent offline work and the old push subscription.
 */
export function AppMovePage() {
  const { t } = useHostmoveT();
  const active = ENABLED_HOSTS.has('app') && isApexHost(window.location.hostname);
  const [state, setState] = useState<State>({ kind: 'checking' });
  const [push, setPush] = useState<Push>('none');
  const [agreed, setAgreed] = useState(false);

  const check = useCallback(async () => {
    setState({ kind: 'checking' });
    const total = await countPendingChanges(5000);
    setState(total === null ? { kind: 'failed' } : total > 0 ? { kind: 'pending', total } : { kind: 'ready' });
  }, []);

  useEffect(() => {
    document.title = `${t('pageTitle')} — Vireek`;
  }, [t]);

  useEffect(() => {
    if (!active) return;
    void check();
    void getPushState().then((s) => setPush(s === 'subscribed' ? 'on' : 'none'));
  }, [active, check]);

  const openApp = () => {
    setApexHold(false);
    window.location.assign(`https://${APP_HOST}/dashboard`);
  };
  const syncHere = () => {
    setApexHold(true);
    window.location.assign('/dashboard');
  };
  const moveAnyway = () => {
    try {
      window.localStorage.setItem(MOVE_ANYWAY_KEY, '1');
    } catch {
      /* the cleared cookie below is enough for this visit */
    }
    openApp();
  };
  const turnOff = async () => {
    const r = await unsubscribeFromPush();
    setPush(r.success ? 'off' : 'failed');
  };

  // Leaving unsent work behind is always an explicit, confirmed choice; also offered when the check itself fails.
  const anyway = (
    <details>
      <summary className="focus-ring min-h-[44px] cursor-pointer py-3 font-semibold text-text-secondary">{t('anywayTitle')}</summary>
      <label className="flex items-start gap-3 py-2 text-text-primary">
        <input type="checkbox" className="mt-0.5 h-5 w-5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>{t('anywayConfirm')}</span>
      </label>
      <Button variant="secondary" disabled={!agreed} onClick={moveAnyway}>{t('anyway')}</Button>
    </details>
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 p-4" aria-busy={active && state.kind === 'checking'}>
      <h1 className="text-xl font-semibold text-text-primary">{t('pageTitle')}</h1>
      {!active ? (
        <p className="text-sm text-text-secondary">{t('inactive')}</p>
      ) : (
        <section aria-live="polite" className="space-y-3 rounded-2xl border border-border bg-bg-secondary p-5 text-sm">
          {state.kind === 'checking' && <p className="text-text-secondary">{t('checking')}</p>}
          {state.kind === 'failed' && (
            <>
              <p role="alert" className="text-text-primary">{t('checkFailed')}</p>
              <Button variant="secondary" onClick={() => void check()}>{t('retry')}</Button>
              {anyway}
            </>
          )}
          {state.kind === 'ready' && (
            <>
              <p className="text-text-primary">{t('ready')}</p>
              <Button onClick={openApp}>{t('open')}</Button>
            </>
          )}
          {state.kind === 'pending' && (
            <>
              <p className="font-semibold text-text-primary">{t('pending', { total: state.total })}</p>
              <Button onClick={syncHere}>{t('syncHere')}</Button>
              {anyway}
            </>
          )}
        </section>
      )}
      {active && push !== 'none' && (
        <section aria-live="polite" className="space-y-3 rounded-2xl border border-border bg-bg-secondary p-5 text-sm text-text-primary">
          {push === 'off' ? (
            <p>{t('pushDone')}</p>
          ) : (
            <>
              <p>{push === 'failed' ? t('pushFailed') : t('pushTitle')}</p>
              <Button variant="secondary" onClick={() => void turnOff()}>{t('pushOff')}</Button>
            </>
          )}
        </section>
      )}
    </main>
  );
}
export default AppMovePage;
