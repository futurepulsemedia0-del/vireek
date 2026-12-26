import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { usePriceGuardT } from '@/i18n/priceGuardNamespace';

type Mode = 'off' | 'shadow' | 'enforce';
interface GuardEvent { id: string; stated_cents: number; outcome: 'detected' | 'corrected' | 'failed'; created_at: string }

export function PriceGuardCard({ canEdit }: { canEdit: boolean }) {
  const { t, language } = usePriceGuardT();
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode>('shadow');
  const [message, setMessage] = useState('');
  const [events, setEvents] = useState<GuardEvent[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'loadError' | 'saveError'>('loading');

  const load = useCallback(async () => {
    setState('loading');
    const [s, e] = await Promise.all([
      supabase.from('price_guard_settings').select('mode, correction_message').maybeSingle(),
      supabase.from('price_guard_events').select('id, stated_cents, outcome, created_at').order('created_at', { ascending: false }).limit(10),
    ]);
    if (s.error || e.error) return setState('loadError');
    setMode((s.data?.mode as Mode) ?? 'shadow');
    setMessage((s.data?.correction_message as string) ?? '');
    setEvents((e.data as GuardEvent[]) ?? []);
    setState('ready');
  }, []);

  useEffect(() => { void load(); }, [load]);

  const trimmed = message.trim();
  const invalid = trimmed !== '' && (trimmed.length < 10 || /[\p{Nd}$€£]/u.test(trimmed));

  const save = async () => {
    if (!user || invalid) return;
    setState('saving');
    const { error } = await supabase.from('price_guard_settings')
      .upsert({ user_id: user.id, mode, correction_message: trimmed || null }, { onConflict: 'user_id' });
    setState(error ? 'saveError' : 'saved');
  };

  return (
    <section className="mb-6 rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark" aria-busy={state === 'loading'}>
      <h2 className="text-sm font-semibold text-text-primary">{t('title')}</h2>
      <p className="mt-1 text-xs text-text-secondary">{t('intro')}</p>

      {state === 'loading' && <p className="mt-4 text-sm text-text-secondary">{t('loading')}</p>}
      {state === 'loadError' && (
        <div role="alert" className="mt-4 text-sm text-danger">
          {t('loadError')}{' '}
          <button type="button" className="focus-ring underline" onClick={() => void load()}>{t('retry')}</button>
        </div>
      )}

      {state !== 'loading' && state !== 'loadError' && (
        <>
          <fieldset disabled={!canEdit} className="mt-4 space-y-2">
            <legend className="sr-only">{t('modeLabel')}</legend>
            {(['off', 'shadow', 'enforce'] as const).map((m) => (
              <label key={m} className="flex items-start gap-2 text-sm text-text-primary">
                <input type="radio" name="price-guard-mode" checked={mode === m} onChange={() => setMode(m)} />
                <span>{t(`mode.${m}`)}</span>
              </label>
            ))}
            <label className="block pt-2 text-xs text-text-secondary">
              {t('messageLabel')}
              <textarea
                className="focus-ring mt-1 w-full rounded-xl border border-border bg-bg-tertiary p-2 text-sm text-text-primary"
                dir="auto" rows={2} maxLength={300} value={message} aria-invalid={invalid}
                onChange={(e) => setMessage(e.target.value)} placeholder={t('messagePlaceholder')}
              />
            </label>
            {invalid && <p role="alert" className="text-xs text-danger">{t('messageInvalid')}</p>}
          </fieldset>

          {canEdit ? (
            <button type="button" onClick={() => void save()} disabled={state === 'saving' || invalid}
              className="focus-ring mt-3 rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-primary disabled:opacity-50">
              {state === 'saving' ? t('saving') : t('save')}
            </button>
          ) : <p className="mt-3 text-xs text-text-secondary">{t('ownerOnly')}</p>}
          <span role="status" className="ms-3 text-xs text-text-secondary">
            {state === 'saved' ? t('saved') : state === 'saveError' ? t('saveError') : ''}
          </span>

          <h3 className="mt-5 text-xs font-semibold text-text-primary">{t('recent')}</h3>
          {events.length === 0 ? <p className="mt-1 text-xs text-text-secondary">{t('empty')}</p> : (
            <ul className="mt-2 space-y-1 text-xs text-text-secondary">
              {events.map((e) => (
                <li key={e.id} className="flex flex-wrap justify-between gap-2">
                  <bdi>{(e.stated_cents / 100).toLocaleString(language, { style: 'currency', currency: 'USD' })}</bdi>
                  <span>{t(`outcome.${e.outcome}`)}</span>
                  <time dateTime={e.created_at}>{new Date(e.created_at).toLocaleString(language)}</time>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
