import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Phone, PhoneForwarded, TriangleAlert, UserRound } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { LiveTranscript } from '@/components/live-calls/LiveTranscript';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { useLiveOpsT } from '@/i18n/liveOpsNamespace';
import { formatAge, smsTemplate, snoozeUntilFor, telHref, type QueueItem, type QueueOutcome } from '@/lib/callQueue';
import { logQueueOutcome, releaseSendKey, sendKeyFor, sendQueueSms } from '@/lib/callQueueData';
import { updateTriageStatus, type TriageItem } from '@/lib/emergencyOps';
import { HandoffError, LIVE_INTENT_LABELS, fetchLines, formatElapsed, mergeLines, requestHandoff, type HandoffMode, type LiveCallLine, type LiveCallRow } from '@/lib/liveCalls';
import type { OpsItem } from '@/lib/liveOps';
import { useRealtimeSubscription } from '@/lib/realtime';
import { errorKind, loadAudioUrl, loadTranscript, setListenedRemote } from '@/lib/voicemailInboxApi';
import type { VoicemailItem } from '@/lib/voicemailInbox';
import { ConversationThread } from './ConversationThread';
import { VoiceOrb, orbStateFor } from './VoiceOrb';
import { Chip, KindChip, panelClass } from './shared';

interface PeekProps {
  item: OpsItem | null;
  nowMs: number;
  offline: boolean;
  businessName: string;
  /** Set when the page's Enter shortcut asks to take over the selected call. */
  takeOverRequest: number;
  onChanged: () => void;
}

export function PeekPanel({ item, nowMs, offline, businessName, takeOverRequest, onChanged }: PeekProps) {
  const { t } = useLiveOpsT();
  if (!item) {
    return (
      <aside aria-label={t('peek.label')} className={panelClass}>
        <p className="text-sm text-text-secondary">{t('pick')}</p>
      </aside>
    );
  }
  const name = item.name || item.phone || t('unknownCaller');
  const { source } = item;

  return (
    <aside aria-label={t('peek.label')} className={`${panelClass} flex flex-col gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto`}>
      <header className="flex items-center gap-3">
        {source.type === 'live_call' && <VoiceOrb state={orbStateFor(source.call, offline)} size={96} />}
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-text-primary">{name}</h2>
          {item.phone && item.name && <p dir="ltr" className="font-mono text-xs text-text-secondary">{item.phone}</p>}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <KindChip kind={item.kind} />
            {item.warm && <Chip tone="accent">{t('warm')}</Chip>}
          </div>
          {item.also.length > 0 && <p className="mt-1 text-xs text-text-secondary">{t('also', { list: item.also.map((k) => t(`kind.${k}`)).join(', ') })}</p>}
        </div>
      </header>

      {source.type === 'live_call' && <LiveCallPeek key={item.id} call={source.call} nowMs={nowMs} takeOverRequest={takeOverRequest} />}
      {source.type === 'queue' && <CallbackPeek key={item.id} item={source.item} nowMs={nowMs} businessName={businessName} onChanged={onChanged} />}
      {source.type === 'message' && <ConversationThread key={item.id} conversation={source.message.conversation} onSent={onChanged} />}
      {source.type === 'voicemail' && <VoicemailPeek key={item.id} voicemail={source.voicemail} onChanged={onChanged} />}
      {source.type === 'triage' && <TriagePeek key={item.id} triage={source.triage} onChanged={onChanged} />}
    </aside>
  );
}

function LiveCallPeek({ call, nowMs, takeOverRequest }: { call: LiveCallRow; nowMs: number; takeOverRequest: number }) {
  const { t } = useLiveOpsT();
  const { toast } = useToast();
  const [lines, setLines] = useState<LiveCallLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState<HandoffMode | null>(null);
  const [requested, setRequested] = useState(false);
  const seenRequest = useRef(takeOverRequest);
  const pending = requested || call.handoff_status === 'requested';
  /** A call that is still ringing cannot be handed off. */
  const connected = call.status === 'in_progress';

  const load = useCallback(async () => {
    setError(false);
    try {
      const fetched = await fetchLines(call.id);
      setLines((prev) => mergeLines(prev, fetched));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [call.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSubscription<LiveCallLine>({
    channelName: `live-ops-lines-${call.id}`,
    table: 'live_call_lines',
    event: 'INSERT',
    filter: `live_call_id=eq.${call.id}`,
    onChange: (payload) => setLines((prev) => mergeLines(prev, [payload.new as LiveCallLine])),
  });

  useEffect(() => {
    if (call.handoff_status === 'failed') setRequested(false);
  }, [call.handoff_status]);

  // Enter opens the confirmation; it never transfers a call by itself.
  useEffect(() => {
    if (takeOverRequest !== seenRequest.current) {
      seenRequest.current = takeOverRequest;
      if (!pending && connected) setMode('take_over');
    }
  }, [takeOverRequest, pending, connected]);

  const handoff = async (chosen: HandoffMode) => {
    try {
      const result = await requestHandoff(call.vapi_call_id, chosen);
      setRequested(true);
      toast(t(chosen === 'take_over' ? 'call.connecting' : 'call.transferring', { number: result.destinationHint }), 'success');
    } catch (e) {
      toast(e instanceof HandoffError ? e.message : t('call.handoffError'), 'error');
    } finally {
      setMode(null);
    }
  };

  return (
    <>
      {call.is_emergency && (
        <div role="status" className="flex items-start gap-2 rounded-inset border border-danger/30 bg-danger-subtle px-3 py-2.5 text-sm text-danger">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('call.emergencyRule')}</p>
            <Link to="/dashboard/on-call" className="focus-ring rounded underline">{t('call.onCall')}</Link>
          </div>
        </div>
      )}
      <section>
        <h3 className="text-sm font-semibold text-text-primary">{t('call.handoffCard')}</h3>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-text-secondary">{t('call.who')}</dt>
          <dd className="min-w-0 break-words text-text-primary">{call.caller_name || call.caller_phone || t('unknownCaller')}</dd>
          <dt className="text-text-secondary">{t('call.problem')}</dt>
          <dd className="text-text-primary">{call.intent ? LIVE_INTENT_LABELS[call.intent] : '—'}</dd>
          <dt className="text-text-secondary">{t('call.started')}</dt>
          <dd className="font-mono tabular-nums text-text-primary">{formatElapsed(nowMs - Date.parse(call.started_at))}</dd>
        </dl>
      </section>

      {call.handoff_status === 'failed' && !requested && <p role="alert" className="rounded-inset bg-danger-subtle px-3 py-2 text-sm text-danger">{t('call.failed')}</p>}
      {pending ? (
        <p role="status" className="rounded-inset border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-text-primary">{t('call.requested')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => setMode('take_over')} disabled={!connected}>
            <UserRound size={15} aria-hidden="true" />
            {t('call.takeOver')}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setMode('transfer')} disabled={!connected}>
            <PhoneForwarded size={15} aria-hidden="true" />
            {t('call.transfer')}
          </Button>
        </div>
      )}

      <section className="rounded-surface border border-border">
        <h3 className="border-b border-border px-3 py-2 text-sm font-semibold text-text-primary">{t('call.transcript')}</h3>
        <LiveTranscript lines={lines} loading={loading && lines.length === 0} error={error} onRetry={() => void load()} live={call.status !== 'ended'} />
      </section>

      <ConfirmDialog
        open={mode !== null}
        title={t(mode === 'transfer' ? 'call.transferTitle' : 'call.takeOverTitle')}
        description={t(mode === 'transfer' ? 'call.transferBody' : 'call.takeOverBody')}
        confirmLabel={t(mode === 'transfer' ? 'call.transfer' : 'call.takeOver')}
        onCancel={() => setMode(null)}
        onConfirm={() => (mode ? handoff(mode) : undefined)}
      />
    </>
  );
}

const OUTCOMES: QueueOutcome[] = ['reached_booked', 'reached_resolved', 'reached_follow_up', 'no_answer', 'left_voicemail', 'not_interested', 'wrong_number', 'do_not_contact'];

function CallbackPeek({ item, nowMs, businessName, onChanged }: { item: QueueItem; nowMs: number; businessName: string; onChanged: () => void }) {
  const { t } = useLiveOpsT();
  const { toast } = useToast();
  const [outcome, setOutcome] = useState<QueueOutcome | null>(null);
  const [note, setNote] = useState('');
  const [texting, setTexting] = useState(false);
  const [message, setMessage] = useState(() => smsTemplate(item.reason, item.customerName, businessName));
  const [busy, setBusy] = useState(false);
  const [confirmDnc, setConfirmDnc] = useState(false);
  const inFlight = useRef(false);

  const record = async (chosen: QueueOutcome, channel: 'call' | 'sms', body?: string) => {
    await logQueueOutcome({ item, outcome: chosen, channel, note: body, snoozeUntil: snoozeUntilFor(chosen) });
    releaseSendKey(item.key);
  };

  const save = async () => {
    if (!outcome || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await record(outcome, 'call', note);
      toast(t('callback.saved'), 'success');
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : t('thread.sendFailed'), 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
      setConfirmDnc(false);
    }
  };

  const sendText = async () => {
    if (!item.phone || !message.trim() || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await sendQueueSms(item.phone, message.trim(), item.customerName, item.key, sendKeyFor(item.key));
      toast(t(result.deferred ? 'callback.scheduled' : 'callback.sent'), 'success');
      await record('texted', 'sms', message.trim());
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : t('thread.sendFailed'), 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <div className="text-sm text-text-secondary">
        <p className="font-medium text-text-primary">{t(`reason.${item.reason}`)}</p>
        <p dir="auto" className="break-words">{item.detail}</p>
        <p>
          {formatAge(item.occurredAt, nowMs)}
          {item.attempts > 0 && <span className="ms-3">{t('callback.attempts', { n: item.attempts })}</span>}
        </p>
      </div>

      {item.callable && item.phone ? (
        <div className="flex flex-wrap gap-2">
          <a href={telHref(item.phone)} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-full bg-cta px-4 text-sm font-medium text-on-cta [@media(pointer:coarse)]:min-h-11">
            <Phone size={15} aria-hidden="true" />
            {t('callback.call')}
          </a>
          <Button type="button" size="sm" variant="secondary" aria-expanded={texting} onClick={() => setTexting((v) => !v)}>
            <MessageSquare size={15} aria-hidden="true" />
            {t('callback.text')}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-text-secondary">{t('callback.noPhone')}</p>
      )}

      {texting && (
        <div>
          <textarea dir="auto" rows={3} maxLength={640} value={message} aria-label={t('callback.message')} onChange={(e) => setMessage(e.target.value)} className="focus-ring w-full rounded-control border border-border bg-bg-primary p-2 text-sm text-text-primary" />
          <Button type="button" size="sm" className="mt-2" loading={busy} disabled={!message.trim()} onClick={() => void sendText()}>
            {t('callback.text')}
          </Button>
        </div>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-text-primary">{t('callback.outcome')}</legend>
        <div className="flex flex-wrap gap-2">
          {OUTCOMES.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={outcome === o}
              onClick={() => setOutcome(o)}
              className={`focus-ring min-h-9 rounded-control border px-3 text-sm [@media(pointer:coarse)]:min-h-11 ${outcome === o ? 'border-cta bg-cta/10 font-semibold text-text-primary' : 'border-border text-text-secondary hover:text-text-primary'}`}
            >
              {t(`outcome.${o}`)}
            </button>
          ))}
        </div>
        <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} aria-label={t('callback.note')} placeholder={t('callback.note')} className="focus-ring mt-2 w-full rounded-control border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary" />
        <Button type="button" size="sm" variant="secondary" className="mt-2" disabled={!outcome} loading={busy && !confirmDnc} onClick={() => (outcome === 'do_not_contact' ? setConfirmDnc(true) : void save())}>
          {t('callback.save')}
        </Button>
      </fieldset>

      <ConfirmDialog open={confirmDnc} title={t('callback.dncTitle')} description={t('callback.dncBody')} confirmLabel={t('callback.dncConfirm')} onCancel={() => setConfirmDnc(false)} onConfirm={save} />
    </>
  );
}

function VoicemailPeek({ voicemail, onChanged }: { voicemail: VoicemailItem; onChanged: () => void }) {
  const { t } = useLiveOpsT();
  const { toast } = useToast();
  const [audio, setAudio] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [busy, setBusy] = useState<'audio' | 'text' | 'heard' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Audio and transcript are sensitive reads: fetched (and logged server-side) only on request.
  const run = async (what: 'audio' | 'text' | 'heard', action: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
    } catch (e) {
      const kind = errorKind(e);
      setError(t(kind === 'forbidden' ? 'voicemail.forbidden' : kind === 'unavailable' ? 'voicemail.unavailable' : 'voicemail.error'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {voicemail.durationSeconds !== null && <p className="text-sm text-text-secondary">{t('voicemail.length', { time: formatElapsed(voicemail.durationSeconds * 1000) })}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="secondary" loading={busy === 'audio'} onClick={() => void run('audio', async () => setAudio(await loadAudioUrl(voicemail)))}>
          {t('voicemail.play')}
        </Button>
        <Button type="button" size="sm" variant="secondary" loading={busy === 'text'} onClick={() => void run('text', async () => setTranscript(await loadTranscript(voicemail)))}>
          {t('voicemail.transcript')}
        </Button>
        {voicemail.callerPhone && (
          <a href={telHref(voicemail.callerPhone)} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-full bg-cta px-4 text-sm font-medium text-on-cta">
            <Phone size={15} aria-hidden="true" />
            {t('voicemail.callBack')}
          </a>
        )}
      </div>
      {audio && <audio controls src={audio} className="w-full" />}
      {transcript && <p dir="auto" className="whitespace-pre-wrap rounded-inset bg-bg-tertiary p-3 text-sm text-text-primary">{transcript}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        loading={busy === 'heard'}
        onClick={() =>
          void run('heard', async () => {
            await setListenedRemote(voicemail, true);
            toast(t('voicemail.heardDone'), 'success');
            onChanged();
          })
        }
      >
        {t('voicemail.heard')}
      </Button>
    </>
  );
}

function TriagePeek({ triage, onChanged }: { triage: TriageItem; onChanged: () => void }) {
  const { t } = useLiveOpsT();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const update = async (status: 'dispatched' | 'resolved') => {
    setBusy(true);
    try {
      await updateTriageStatus(triage.id, status);
      toast(t('triage.saved'), 'success');
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : t('thread.sendFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {triage.reason && (
        <p className="text-sm text-text-primary">
          <span className="text-text-secondary">{t('triage.reason')}: </span>
          {triage.reason}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {triage.phone && (
          <a href={telHref(triage.phone)} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-full bg-cta px-4 text-sm font-medium text-on-cta">
            <Phone size={15} aria-hidden="true" />
            {t('callback.call')}
          </a>
        )}
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void update('dispatched')}>{t('triage.dispatched')}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void update('resolved')}>{t('triage.resolved')}</Button>
      </div>
    </>
  );
}
