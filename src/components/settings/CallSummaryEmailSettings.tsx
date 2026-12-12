import { useCallback, useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlag';
import { supabase } from '@/lib/supabase';
import { useCallSummaryEmailT } from '@/i18n/callSummaryEmailNamespace';

interface Prefs {
  enabled: boolean;
  include_team: boolean;
  min_duration_seconds: number;
  skip_spam: boolean;
  include_caller_phone: boolean;
}

const DEFAULTS: Prefs = { enabled: true, include_team: false, min_duration_seconds: 10, skip_spam: true, include_caller_phone: true };
const MIN_DURATION_OPTIONS = [0, 10, 30, 60, 120];
const COLUMNS = 'enabled, include_team, min_duration_seconds, skip_spam, include_caller_phone';

function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${checked ? 'bg-accent' : 'bg-bg-tertiary'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-bg-secondary shadow-sm transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
    </button>
  );
}

function Row({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium text-text-primary">{title}</p>
        <p className="mt-0.5 text-xs text-text-secondary">{hint}</p>
      </div>
      {children}
    </div>
  );
}

/** Owner-only card. Hidden entirely while the `call_summary_email` flag is off for this account. */
export function CallSummaryEmailSettings() {
  const { user, isOwner } = useAuth();
  const { toast } = useToast();
  const { t, language } = useCallSummaryEmailT();
  const { isEnabled } = useFeatureFlags();
  const flagOn = isEnabled('call_summary_email');
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saving, setSaving] = useState(false);
  const [lastSent, setLastSent] = useState<string | null>(null);
  const uid = user?.id ?? null;

  const load = useCallback(async () => {
    if (!uid) return;
    setState('loading');
    const [p, s] = await Promise.all([
      supabase.from('call_summary_email_prefs').select(COLUMNS).eq('user_id', uid).maybeSingle(),
      supabase.from('call_summary_emails').select('sent_at').eq('status', 'sent').order('sent_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (p.error) { setState('error'); return; }
    setPrefs({ ...DEFAULTS, ...((p.data as Partial<Prefs> | null) ?? {}) });
    setLastSent(s.error ? null : ((s.data as { sent_at: string | null } | null)?.sent_at ?? null));
    setState('ready');
  }, [uid]);

  useEffect(() => {
    if (flagOn && isOwner) void load();
  }, [flagOn, isOwner, load]);

  const save = useCallback(async (patch: Partial<Prefs>) => {
    if (!uid) return;
    const previous = prefs;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSaving(true);
    const { error } = await supabase
      .from('call_summary_email_prefs')
      .upsert({ user_id: uid, ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    setSaving(false);
    if (error) {
      setPrefs(previous);
      toast(t('saveError'), 'error');
    }
  }, [prefs, t, toast, uid]);

  if (!flagOn || !isOwner) return null;

  const options = MIN_DURATION_OPTIONS.includes(prefs.min_duration_seconds)
    ? MIN_DURATION_OPTIONS
    : [...MIN_DURATION_OPTIONS, prefs.min_duration_seconds].sort((a, b) => a - b);

  return (
    <section id="call-summary-email" className="mt-4 rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
          <Mail size={16} />
        </span>
        <div>
          <h2 className="text-base font-semibold text-text-primary">{t('title')}</h2>
          <p className="text-sm text-text-secondary">{t('subtitle')}</p>
        </div>
      </div>

      <div className="mt-5">
        {state === 'loading' && <div className="h-24 animate-pulse rounded-xl bg-bg-tertiary" aria-hidden="true" />}
        {state === 'error' && (
          <div role="alert" className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
            <p className="text-sm text-text-secondary">{t('loadError')}</p>
            <button type="button" onClick={() => void load()} className="focus-ring rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-tertiary">
              {t('retry')}
            </button>
          </div>
        )}
        {state === 'ready' && (
          <div className="divide-y divide-border/60">
            <Row title={t('enabledTitle')} hint={t('enabledHint')}>
              <Switch label={t('enabledTitle')} checked={prefs.enabled} disabled={saving} onChange={(v) => void save({ enabled: v })} />
            </Row>
            {prefs.enabled && (
              <>
                <Row title={t('teamTitle')} hint={t('teamHint')}>
                  <Switch label={t('teamTitle')} checked={prefs.include_team} disabled={saving} onChange={(v) => void save({ include_team: v })} />
                </Row>
                <Row title={t('phoneTitle')} hint={t('phoneHint')}>
                  <Switch label={t('phoneTitle')} checked={prefs.include_caller_phone} disabled={saving} onChange={(v) => void save({ include_caller_phone: v })} />
                </Row>
                <Row title={t('spamTitle')} hint={t('spamHint')}>
                  <Switch label={t('spamTitle')} checked={prefs.skip_spam} disabled={saving} onChange={(v) => void save({ skip_spam: v })} />
                </Row>
                <Row title={t('minTitle')} hint={t('minHint')}>
                  <select
                    aria-label={t('minTitle')}
                    value={prefs.min_duration_seconds}
                    disabled={saving}
                    onChange={(e) => void save({ min_duration_seconds: Number(e.target.value) })}
                    className="focus-ring rounded-lg border border-border bg-bg-secondary px-3 py-1.5 text-sm text-text-primary disabled:opacity-50"
                  >
                    {options.map((s) => (
                      <option key={s} value={s}>{s === 0 ? t('minNever') : t('minSeconds', { seconds: s })}</option>
                    ))}
                  </select>
                </Row>
              </>
            )}
            {lastSent && (
              <p className="pt-3 text-xs text-text-muted">{t('lastSent', { when: new Date(lastSent).toLocaleString(language) })}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
