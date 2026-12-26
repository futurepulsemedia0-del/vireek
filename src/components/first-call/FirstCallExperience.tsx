import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Check, Mic, Phone, PhoneOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { useRealtimeSubscription } from '@/lib/realtime';
import { getVapiClient, VAPI_DEMO_ASSISTANT_ID } from '@/lib/vapi';
import { SarahOrb, type SarahState } from '@/components/sarah/SarahOrb';
import { useFirstCallT } from '@/i18n/firstCallNamespace';
import { ADDITIONAL_TRADES, industryLabel } from '@/lib/additionalTrades';
import { isSuccess, mergeSession } from '@/lib/firstCallView';
import {
  FirstCallError, HOURS_PRESETS, adviceFor, cancelFirstCall, fetchBooking, fetchSession, fetchTranscript, isTerminal,
  parseDestination, refreshFirstCall, reportBrowserCall, saveQuickSetup, secondsBetween, stagesOf, startFirstCall,
  trackFirstCallOnce, type BookingSummary, type FirstCallSession, type TranscriptLine,
} from '@/lib/firstCall';

const TRADES = ['hvac', 'plumbing', 'electrical', 'roofing', ...ADDITIONAL_TRADES.map((x) => x.value), 'general_home_services', 'other'];
const KEEP_HOURS = 'keep';
const RESUME_KEY = 'vk_fc_session';
const INPUT = 'focus-ring min-h-11 w-full rounded-control border border-border bg-bg-primary px-3.5 text-sm text-text-primary';
const BTN = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold transition-all disabled:opacity-60';
const PRIMARY = `${BTN} bg-accent text-on-accent hover:brightness-110`;
const SECONDARY = `${BTN} border border-border bg-bg-secondary text-text-primary hover:bg-bg-tertiary`;
const CARD = 'rounded-surface border border-border bg-bg-secondary p-5';

/** Storage can be blocked; resuming is a convenience only. */
const remember = (id: string | null) => {
  try {
    if (id) sessionStorage.setItem(RESUME_KEY, id);
    else sessionStorage.removeItem(RESUME_KEY);
  } catch { /* ignore */ }
};

function orbFor(s: FirstCallSession | null, browserLive: boolean): SarahState {
  if (browserLive) return 'listening';
  if (!s) return 'idle';
  if (s.status === 'in_call') return s.first_transcript_at ? 'speaking' : 'listening';
  if (s.status === 'ringing' || s.status === 'created') return 'thinking';
  return s.status === 'waiting_for_number' ? 'offline' : 'idle';
}

export function FirstCallExperience() {
  const { user, profile } = useAuth();
  const { t, language } = useFirstCallT();
  const userId = user?.id ?? null;
  const [phase, setPhase] = useState<'setup' | 'call'>('setup');

  const [name, setName] = useState(profile?.company_name ?? '');
  const [trade, setTrade] = useState('');
  const [preset, setPreset] = useState(HOURS_PRESETS[0].id);
  const [hasHours, setHasHours] = useState(false);
  const [setupErr, setSetupErr] = useState('');
  const [saving, setSaving] = useState(false);

  const [phone, setPhone] = useState('');
  const [notify, setNotify] = useState(false);
  const [phoneErr, setPhoneErr] = useState('');
  const [session, setSession] = useState<FirstCallSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [booking, setBooking] = useState<BookingSummary | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [browserLive, setBrowserLive] = useState(false);
  const levelRef = useRef(0);
  const browserBusy = useRef(false);
  const browserCancelled = useRef(false);
  const statusRef = useRef<HTMLParagraphElement>(null);

  const num = useCallback((n: number) => new Intl.NumberFormat(language).format(n), [language]);
  const apply = useCallback((s: FirstCallSession | null) => setSession((prev) => mergeSession(prev, s)), []);
  const failText = useCallback(
    (code: string, part: 'title' | 'body') => t(`fail.${code}.${part}`, { defaultValue: t(`fail.default.${part}`) }),
    [t],
  );

  // Teammates never rename the business or change its hours: they go straight to the call.
  // Owners get their saved trade pre-filled, and existing hours are kept unless they pick new ones.
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void (async () => {
      const owner = await Promise.resolve(supabase.rpc('get_account_owner_id')).catch(() => null);
      if (!alive) return;
      if (typeof owner?.data === 'string' && owner.data !== userId) return setPhase('call');
      const { data } = await supabase.from('business_profile').select('primary_industry,business_hours').eq('user_id', userId).maybeSingle();
      if (!alive) return;
      const row = data as { primary_industry?: string | null; business_hours?: Record<string, unknown> | null } | null;
      const saved = row?.primary_industry;
      if (saved && TRADES.includes(saved)) setTrade((cur) => cur || saved);
      if (row?.business_hours && Object.keys(row.business_hours).length > 0) {
        setHasHours(true);
        setPreset(KEEP_HOURS);
      }
    })();
    return () => { alive = false; };
  }, [userId]);

  // A reload during a call picks the same call back up.
  useEffect(() => {
    let id: string | null = null;
    try { id = sessionStorage.getItem(RESUME_KEY); } catch { /* ignore */ }
    if (!id) return;
    void fetchSession(id).then((s) => {
      if (s && s.channel === 'phone' && !isTerminal(s.status)) { setSession(s); setPhase('call'); }
      else remember(null);
    }).catch(() => undefined);
  }, []);

  const sessionId = session?.id ?? null;
  const live = !!session && !isTerminal(session.status);
  const phoneLive = live && session?.channel === 'phone';

  useRealtimeSubscription({
    channelName: `first-call-${sessionId ?? 'none'}`, table: 'first_call_sessions', event: 'UPDATE',
    filter: sessionId ? `id=eq.${sessionId}` : undefined, enabled: live,
    onChange: (p) => apply(p.new as unknown as FirstCallSession),
  });
  // Poll every 2 s; every third tick also ask the provider, in case its webhook never arrives.
  useEffect(() => {
    if (!sessionId || !phoneLive) return;
    let tick = 0;
    const id = window.setInterval(() => {
      tick += 1;
      setNowMs(Date.now());
      void fetchSession(sessionId).then(apply).catch(() => undefined);
      if (tick % 3 === 0) void refreshFirstCall(sessionId).then((r) => apply(r.session)).catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(id);
  }, [sessionId, phoneLive, apply]);

  // The booking is usually written by post-call processing, after the call is already over.
  const awaitBooking = session?.channel === 'phone' && session.status === 'completed' && !session.job_id;
  useEffect(() => {
    if (!sessionId || !awaitBooking) return;
    let left = 30;
    const id = window.setInterval(() => {
      if (--left <= 0) window.clearInterval(id);
      void fetchSession(sessionId).then(apply).catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(id);
  }, [sessionId, awaitBooking, apply]);

  const answered = session?.channel === 'phone' && !!session.answered_at;
  useEffect(() => {
    if (!sessionId || !answered) return;
    let stop = false;
    let callId: string | null = null;
    const pull = async () => {
      if (!callId) {
        const { data } = await supabase.from('first_call_sessions').select('vapi_call_id').eq('id', sessionId).maybeSingle();
        callId = (data as { vapi_call_id: string | null } | null)?.vapi_call_id ?? null;
      }
      if (!callId || stop) return;
      const next = await fetchTranscript(callId);
      if (!stop && next.length) setLines(next);
    };
    void pull().catch(() => undefined);
    const id = phoneLive ? window.setInterval(() => void pull().catch(() => undefined), 2500) : undefined;
    return () => { stop = true; window.clearInterval(id); };
  }, [sessionId, answered, phoneLive]);

  useEffect(() => {
    if (session?.job_id) void fetchBooking(session.job_id).then(setBooking).catch(() => undefined);
  }, [session?.job_id]);
  useEffect(() => {
    if (!session) return;
    trackFirstCallOnce(session);
    if (isTerminal(session.status)) remember(null);
  }, [session]);
  useEffect(() => { if (sessionId) statusRef.current?.focus(); }, [sessionId]);
  useEffect(() => () => { try { getVapiClient().stop(); } catch { /* not configured */ } }, []);

  const saveSetup = async () => {
    if (!userId) return;
    if (name.trim().length < 2) return setSetupErr(t('setup.errName'));
    if (!trade) return setSetupErr(t('setup.errTrade'));
    setSetupErr(''); setSaving(true);
    try {
      await saveQuickSetup(userId, { companyName: name, industry: trade, hours: HOURS_PRESETS.find((p) => p.id === preset)?.hours });
      setPhase('call');
    } catch {
      setSetupErr(t('setup.errSave'));
    } finally { setSaving(false); }
  };

  const ringMe = async () => {
    const d = parseDestination(phone);
    if (!d.ok) return setPhoneErr(t(`number.${d.code}`));
    setPhoneErr(''); setError(''); setBusy(true); setLines([]); setBooking(null);
    try {
      const r = await startFirstCall({ channel: 'phone', phone, notifyWhenReady: notify });
      setSession(r.session);
      remember(r.session?.id ?? null);
    } catch (e) {
      const code = e instanceof FirstCallError ? e.code : 'default';
      if (code === 'invalid_number' || code === 'unsupported_destination') setPhoneErr(t(`number.${code}`));
      else {
        const wait = e instanceof FirstCallError && e.retryAfterSeconds
          ? ` ${t('retryIn', { n: num(Math.ceil(e.retryAfterSeconds / 60)) })}` : '';
        setError(`${failText(code, 'body')}${wait}`);
      }
    } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!session) return;
    setError('');
    if (session.channel === 'browser') {
      // Cancelling while connecting must also stop the microphone session, even if it connects late.
      browserCancelled.current = true;
      browserBusy.current = false;
      try { getVapiClient().stop(); } catch { /* not configured */ }
    }
    try {
      const r = await cancelFirstCall(session.id);
      apply(r.session);
      if (r.hung_up === false) setError(t('hangUpManually'));
    } catch {
      setError(t('hangUpManually'));
    }
  };

  const talkInBrowser = async () => {
    if (browserBusy.current) return;
    browserBusy.current = true;
    browserCancelled.current = false;
    setError(''); setLines([]); setBooking(null);
    try {
      // Stop the ringing phone first, so the owner never has two Sarahs at once.
      if (session && phoneLive) await cancelFirstCall(session.id).catch(() => null);
      remember(null);
      const record = (await startFirstCall({ channel: 'browser' }).catch(() => null))?.session ?? null;
      setSession(record);
      const report = (event: 'answered' | 'ended') => {
        if (record) void reportBrowserCall(record.id, event).then((r) => apply(r.session)).catch(() => undefined);
      };
      let ended = false;
      const finish = () => {
        setBrowserLive(false);
        browserBusy.current = false;
        if (!ended) { ended = true; report('ended'); }
      };
      const vapi = getVapiClient();
      vapi.removeAllListeners();
      vapi.on('call-start', () => {
        if (browserCancelled.current) return void vapi.stop();
        setBrowserLive(true);
        report('answered');
      });
      vapi.on('call-end', finish);
      vapi.on('volume-level', (v: number) => { levelRef.current = v; });
      vapi.on('error', () => { finish(); setError(t('browser.error')); });
      vapi.on('message', (m: { type?: string; transcriptType?: string; role?: string; transcript?: string }) => {
        if (m.type === 'transcript' && m.transcriptType === 'final' && m.transcript) {
          const content = m.transcript;
          setLines((l) => [...l, { id: l.length + 1, role: m.role === 'user' ? 'caller' : 'assistant', content }]);
        }
      });
      await vapi.start(VAPI_DEMO_ASSISTANT_ID, {
        variableValues: { company_name: name || 'your business', assistant_name: 'Sarah', industry: industryLabel(trade) },
      });
      if (browserCancelled.current) vapi.stop();
    } catch {
      browserBusy.current = false;
      setError(t('browser.error'));
    }
  };

  const stages = useMemo(() => (session ? stagesOf(session) : []), [session]);
  const terminal = !!session && isTerminal(session.status);
  const success = isSuccess(session);
  const advice = session ? adviceFor(session, nowMs) : 'none';
  const code = session?.failure_code ?? null;
  const seconds = session ? secondsBetween(session.signup_at, session.answered_at) : null;
  const ringing = session?.status === 'ringing' || session?.status === 'created';
  const status = browserLive ? t('status.browser')
    : session?.status === 'waiting_for_number' ? failText('number_pending', 'title')
    : ringing ? t(session?.channel === 'phone' ? 'status.ringing' : 'status.connecting')
    : session?.status === 'in_call' ? t('status.inCall')
    : success ? t('status.success')
    : code ? failText(code, 'title') : t('status.finished');

  return (
    <main className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      <div className="flex items-center gap-3">
        <SarahOrb state={phase === 'setup' ? 'idle' : orbFor(session, browserLive)} size={48} amplitudeRef={levelRef} decorative />
        <div>
          <h1 className="font-display text-2xl font-semibold text-text-primary">{t(`${phase}.title`)}</h1>
          <p className="text-sm text-text-secondary">{t(`${phase}.subtitle`)}</p>
        </div>
      </div>

      {phase === 'setup' && (
        <form className="mt-8 space-y-5" onSubmit={(e) => { e.preventDefault(); void saveSetup(); }} noValidate>
          <label className="block text-sm font-medium text-text-primary">{t('setup.name')}
            <input className={`${INPUT} mt-1.5`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" aria-invalid={!!setupErr && name.trim().length < 2} />
          </label>
          <label className="block text-sm font-medium text-text-primary">{t('setup.trade')}
            <select className={`${INPUT} mt-1.5`} value={trade} onChange={(e) => setTrade(e.target.value)}>
              <option value="">{t('setup.choose')}</option>
              {TRADES.map((v) => <option key={v} value={v}>{t(`trade.${v}`)}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-text-primary">{t('setup.hours')}
            <select className={`${INPUT} mt-1.5`} value={preset} onChange={(e) => setPreset(e.target.value)}>
              {hasHours && <option value={KEEP_HOURS}>{t('hours.keep')}</option>}
              {HOURS_PRESETS.map((p) => <option key={p.id} value={p.id}>{t(`hours.${p.id}`)}</option>)}
            </select>
            <span className="mt-1 block text-xs font-normal text-text-secondary">{t('setup.hoursHelp')}</span>
          </label>
          <p role={setupErr ? 'alert' : undefined} className="min-h-5 text-sm text-danger">{setupErr}</p>
          <button type="submit" className={`${PRIMARY} w-full`} disabled={saving}>{t(saving ? 'setup.saving' : 'setup.continue')}</button>
        </form>
      )}

      {phase === 'call' && (
        <div className="mt-8 space-y-5">
          {!session && !browserLive && (
            <form className={`space-y-4 ${CARD}`} onSubmit={(e) => { e.preventDefault(); void ringMe(); }} noValidate>
              <label className="block text-sm font-medium text-text-primary">{t('number.label')}
                <input className={`${INPUT} mt-1.5`} type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="(512) 555-0123  ·  +44 7700 900123" value={phone}
                  onChange={(e) => { setPhone(e.target.value); setPhoneErr(''); }} aria-describedby="fc-phone-help" aria-invalid={!!phoneErr} />
              </label>
              <p id="fc-phone-help" className="text-xs text-text-secondary">{t('number.help')}</p>
              <p role={phoneErr ? 'alert' : undefined} className="min-h-5 text-sm text-danger">{phoneErr}</p>
              <label className="flex min-h-11 items-center gap-2.5 text-sm text-text-secondary">
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="h-4 w-4" />
                {t('number.notify')}
              </label>
              <button type="submit" className={`${PRIMARY} w-full`} disabled={busy}><Phone size={16} aria-hidden="true" />{t(busy ? 'number.starting' : 'number.ring')}</button>
              <button type="button" className={`${SECONDARY} w-full`} onClick={() => void talkInBrowser()}><Mic size={16} aria-hidden="true" />{t('browser.noSignal')}</button>
            </form>
          )}

          {(session || browserLive) && (
            <section aria-label={t('progress')} className={CARD}>
              <p ref={statusRef} tabIndex={-1} role="status" aria-live="polite" className="focus-ring text-sm font-semibold text-text-primary" data-testid="fc-status">{status}</p>
              {session?.channel === 'phone' && (
                <ol className="mt-4 space-y-2" data-testid="fc-stages">
                  {stages.map((s) => (
                    <li key={s.id} className="flex items-center gap-2.5 text-sm" aria-current={s.active ? 'step' : undefined}>
                      <span className={`flex h-5 w-5 items-center justify-center rounded-full ${s.done ? 'bg-success text-on-success' : s.active ? 'border-2 border-accent' : 'border border-border'}`}>
                        {s.done && <Check size={12} aria-hidden="true" />}
                      </span>
                      <span className={s.done ? 'text-text-primary' : 'text-text-secondary'}>{t(`stage.${s.id}`)}{s.active ? '…' : ''}</span>
                    </li>
                  ))}
                </ol>
              )}

              {(lines.length > 0 || session?.status === 'in_call' || browserLive) && (
                <div className="mt-5 max-h-64 space-y-2 overflow-y-auto rounded-control bg-bg-tertiary/60 p-3" role="log" tabIndex={0} aria-label={t('transcript.label')} data-testid="fc-transcript">
                  {lines.length === 0 && <p className="text-sm text-text-secondary">{t('transcript.waiting')}</p>}
                  {lines.map((l) => (
                    <p key={l.id} className="text-sm"><span className="font-semibold text-text-primary">{l.role === 'assistant' ? 'Sarah' : t('transcript.you')}: </span><bdi className="text-text-secondary">{l.content}</bdi></p>
                  ))}
                </div>
              )}

              {booking && (
                <div className="mt-4 flex items-start gap-3 rounded-control border border-success/30 bg-success-subtle p-4" data-testid="fc-booking">
                  <CalendarCheck size={18} aria-hidden="true" className="mt-0.5 text-success" />
                  <div className="text-sm">
                    <p className="font-semibold text-text-primary">{t('booking.title')}{booking.service_type ? `: ${booking.service_type}` : ''}</p>
                    <p className="text-text-secondary">{booking.scheduled_datetime ? new Date(booking.scheduled_datetime).toLocaleString(language) : t('booking.tbc')}</p>
                    <p className="mt-1 text-xs text-text-secondary">{t('booking.note')} <Link className="underline" to="/dashboard/jobs">{t('booking.jobs')}</Link></p>
                  </div>
                </div>
              )}

              {success && seconds !== null && seconds <= 900 && (
                <p className="mt-4 text-sm text-text-secondary" data-testid="fc-celebrate">{seconds < 60 ? t('done.seconds', { n: num(seconds) }) : t('done.minutes', { n: num(Math.round(seconds / 60)) })}</p>
              )}

              {terminal && !success && code && (
                <div role="alert" className="mt-4 rounded-control bg-bg-tertiary/60 p-4 text-sm"><p className="font-semibold text-text-primary">{failText(code, 'title')}</p><p className="mt-1 text-text-secondary">{failText(code, 'body')}</p></div>
              )}
              {session?.status === 'waiting_for_number' && <p className="mt-3 text-sm text-text-secondary">{failText('number_pending', 'body')}</p>}

              <div className="mt-5 flex flex-wrap gap-3">
                {live && !browserLive && <button type="button" className={SECONDARY} onClick={() => void cancel()}><PhoneOff size={16} aria-hidden="true" />{t('cancel')}</button>}
                {browserLive && <button type="button" className={SECONDARY} onClick={() => getVapiClient().stop()}><PhoneOff size={16} aria-hidden="true" />{t('endCall')}</button>}
                {terminal && !success && <button type="button" className={PRIMARY} onClick={() => { setSession(null); setLines([]); setError(''); }}>{t('tryAgain')}</button>}
                {(advice === 'offer_browser' || (terminal && !success)) && !browserLive && <button type="button" className={SECONDARY} onClick={() => void talkInBrowser()}><Mic size={16} aria-hidden="true" />{t('browser.instead')}</button>}
              </div>
            </section>
          )}

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          {(success || (!browserLive && terminal)) && (
            <section aria-labelledby="fc-next" className={CARD}>
              <h2 id="fc-next" className="text-sm font-semibold text-text-primary">{t('next.title')}</h2>
              <ul className="mt-3 space-y-1">
                {[['/onboarding', 'next.setup'], ['/dashboard/phone-numbers', 'next.forward'], ['/dashboard/today', 'next.today']].map(([to, key]) => (
                  <li key={to}><Link to={to} className="focus-ring flex min-h-11 items-center rounded-control px-2 text-sm font-medium text-accent hover:bg-accent/10">{t(key)}</Link></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
