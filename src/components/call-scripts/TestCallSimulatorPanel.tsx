import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Send, Loader2, Bot, User, Copy, TriangleAlert as AlertTriangle, CircleCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useCallSimulatorT } from '@/i18n/callSimulatorNamespace';
import {
  SIM_LIMITS,
  SimulatorError,
  scenarioLabel,
  scriptLockViolations,
  simulateTurn,
  validateScriptDraft,
  type ReplyFlag,
  type ScenarioKey,
  type SimulatorTurn,
} from '@/lib/callScripts';

/** Keys into callSimulator.json → starters.<scenario>.<key>. */
const STARTER_KEYS: Record<ScenarioKey, string[]> = {
  emergency: ['a', 'b', 'c'],
  after_hours: ['a', 'b'],
  new_inquiry: ['a', 'b'],
  price_quote: ['a', 'b'],
  reschedule_cancel: ['a', 'b'],
  existing_customer: ['a', 'b'],
  complaint: ['a', 'b'],
};

/** Server error codes that have their own translated message. */
const KNOWN_ERRORS = new Set([
  'unauthenticated',
  'forbidden',
  'rate_limited',
  'limiter_unavailable',
  'budget_exceeded',
  'ai_timeout',
  'guardrail_blocked',
  'locked_language',
  'invalid_script',
  'network',
]);

interface ShownTurn extends SimulatorTurn {
  flags?: ReplyFlag[];
}

interface TestCallSimulatorProps {
  scenario: ScenarioKey;
  opening_line: string;
  body: string;
  /** null = the unsaved editor draft; a number = that saved version. */
  sourceVersion: number | null;
}

export function TestCallSimulator({ scenario, opening_line, body, sourceVersion }: TestCallSimulatorProps) {
  const { t } = useCallSimulatorT();
  const [turns, setTurns] = useState<ShownTurn[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const requestRef = useRef(0);
  const endRef = useRef<HTMLDivElement | null>(null);

  const check = validateScriptDraft({ scenario, opening_line, body });
  const locks = useMemo(() => scriptLockViolations(opening_line, body), [opening_line, body]);
  const blocked = !check.ok || locks.length > 0;
  const atLimit = turns.length >= SIM_LIMITS.maxTurns - 1;
  const opening = opening_line.trim();

  const reset = useCallback(() => {
    requestRef.current += 1; // invalidate any in-flight reply
    setTurns([]);
    setInput('');
    setErrorCode(null);
    setPending(false);
    setLastLatency(null);
    setCopyState('idle');
  }, []);

  // A different scenario is a different call.
  useEffect(() => {
    reset();
  }, [scenario, reset]);

  // Unmount: drop any reply that is still on its way.
  useEffect(() => () => {
    requestRef.current += 1;
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [turns, pending]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const run = useCallback(
    async (history: ShownTurn[]) => {
      const id = ++requestRef.current;
      setPending(true);
      setErrorCode(null);
      try {
        const res = await simulateTurn({
          scenario,
          opening_line,
          body,
          turns: history.map(({ role, content }) => ({ role, content })),
        });
        if (id !== requestRef.current) return;
        setTurns([...history, { role: 'assistant', content: res.reply, flags: res.review }]);
        setLastLatency(res.latencyMs);
      } catch (e) {
        if (id !== requestRef.current) return;
        const code = e instanceof SimulatorError && e.code ? e.code : 'generic';
        if (e instanceof SimulatorError && e.retryAfter) setCooldown(Math.min(e.retryAfter, 3600));
        setErrorCode(code);
      } finally {
        if (id === requestRef.current) setPending(false);
      }
    },
    [scenario, opening_line, body],
  );

  const canSend = !pending && !blocked && !atLimit && cooldown === 0;

  const send = (text: string) => {
    const content = text.trim().slice(0, SIM_LIMITS.maxCallerChars);
    if (!content || !canSend) return;
    const base: ShownTurn[] = turns.length === 0 && opening ? [{ role: 'assistant', content: opening }] : turns;
    const next: ShownTurn[] = [...base, { role: 'caller', content }];
    setTurns(next);
    setInput('');
    setCopyState('idle');
    void run(next);
  };

  const retry = () => {
    if (!canSend || turns.length === 0 || turns[turns.length - 1].role !== 'caller') return;
    void run(turns);
  };

  const shown: ShownTurn[] = turns.length === 0 && opening ? [{ role: 'assistant', content: opening }] : turns;
  const flaggedReplies = turns.filter((x) => x.role === 'assistant' && x.flags && x.flags.length > 0).length;
  const reviewedReplies = turns.filter((x) => x.role === 'assistant' && x.flags).length;

  const copyTranscript = async () => {
    const text = shown
      .map((x) => `${x.role === 'caller' ? t('callerPrefix') : t('assistantPrefix')} ${x.content}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const source = sourceVersion === null ? t('sourceDraft') : t('sourceVersion', { number: sourceVersion });
  const errorText = errorCode ? t(`errors.${KNOWN_ERRORS.has(errorCode) ? errorCode : 'generic'}`) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-text-secondary">
          {t('intro', { source, scenario: scenarioLabel(scenario).toLowerCase() })}
        </p>
        <div className="flex shrink-0 gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => void copyTranscript()} disabled={turns.length === 0}>
            <Copy size={15} aria-hidden="true" />
            {t('copyTranscript')}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={turns.length === 0 && !errorCode}>
            <RotateCcw size={15} aria-hidden="true" />
            {t('newCall')}
          </Button>
        </div>
      </div>

      {copyState !== 'idle' && (
        <p role="status" className="text-xs text-text-secondary">
          {copyState === 'copied' ? t('copied') : t('copyFailed')}
        </p>
      )}

      {locks.length > 0 ? (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-text-primary">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <p className="font-medium">{t('lockedTitle')}</p>
            <ul className="mt-1 list-disc ps-5">
              {locks.map((v) => (
                <li key={v.ruleId}>{t(`locks.${v.ruleId}`)}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : !check.ok ? (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-subtle px-4 py-3 text-sm text-text-primary">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
          <span>{t('errors.invalid_script')}</span>
        </div>
      ) : null}

      <div
        className="max-h-[420px] min-h-[220px] space-y-3 overflow-y-auto rounded-2xl border border-border bg-bg-primary p-4"
        role="log"
        aria-live="polite"
        aria-label={t('logLabel')}
      >
        {shown.length === 0 ? (
          <div className="flex h-[188px] flex-col items-center justify-center text-center">
            <Bot size={22} className="text-text-secondary" aria-hidden="true" />
            <p className="mt-2 text-sm text-text-secondary">{t('emptyLog')}</p>
          </div>
        ) : (
          shown.map((x, i) => (
            <div key={i} className={`flex gap-2 ${x.role === 'caller' ? 'justify-end' : 'justify-start'}`}>
              {x.role === 'assistant' && (
                <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent" aria-hidden="true">
                  <Bot size={14} />
                </span>
              )}
              <div className="max-w-[85%]">
                <p
                  dir="auto"
                  className={`whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                    x.role === 'caller' ? 'bg-accent text-on-accent' : 'bg-bg-tertiary text-text-primary'
                  }`}
                >
                  <span className="sr-only">{x.role === 'caller' ? t('callerPrefix') : t('assistantPrefix')} </span>
                  {x.content}
                </p>
                {x.flags && x.flags.length > 0 && (
                  <div className="mt-1.5 rounded-lg border border-warning/30 bg-warning-subtle px-3 py-2 text-xs text-text-primary">
                    <p className="font-medium">{t('reviewHeading')}</p>
                    <ul className="mt-0.5 list-disc ps-4">
                      {x.flags.map((f) => (
                        <li key={f}>{t(`flags.${f}`)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {x.role === 'caller' && (
                <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-bg-tertiary text-text-secondary" aria-hidden="true">
                  <User size={14} />
                </span>
              )}
            </div>
          ))
        )}
        {pending && (
          <div className="flex items-center gap-2 text-xs text-text-secondary">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" /> {t('replying')}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {errorText && (
        <div role="alert" className="flex flex-col gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="text-text-primary">
            {errorText}
            {cooldown > 0 && <> {t('rateWait', { seconds: cooldown })}</>}
          </span>
          {turns.length > 0 && turns[turns.length - 1].role === 'caller' && (
            <Button type="button" variant="secondary" size="sm" onClick={retry} disabled={!canSend}>
              {t('retry')}
            </Button>
          )}
        </div>
      )}

      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {STARTER_KEYS[scenario].map((k) => {
            const line = t(`starters.${scenario}.${k}`);
            return (
              <button
                key={k}
                type="button"
                onClick={() => send(line)}
                disabled={!canSend}
                className="focus-ring rounded-full border border-border bg-bg-secondary px-3 py-1.5 text-xs text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary disabled:opacity-50"
              >
                {line}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            aria-label={t('inputLabel')}
            dir="auto"
            value={input}
            maxLength={SIM_LIMITS.maxCallerChars}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            disabled={blocked || atLimit}
            placeholder={atLimit ? t('limitReached') : t('inputPlaceholder')}
          />
        </div>
        <Button type="button" onClick={() => send(input)} disabled={!input.trim() || !canSend} aria-label={t('send')}>
          <Send size={16} aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
      </div>

      {reviewedReplies > 0 && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-text-secondary">
          {flaggedReplies > 0 ? (
            <AlertTriangle size={13} className="text-warning" aria-hidden="true" />
          ) : (
            <CircleCheck size={13} className="text-success" aria-hidden="true" />
          )}
          {flaggedReplies > 0 ? t('reviewSummary', { count: flaggedReplies }) : t('reviewClean')} {t('reviewEnglishOnly')}
        </p>
      )}
      {lastLatency !== null && (
        <p className="text-xs text-text-secondary">{t('latency', { seconds: (lastLatency / 1000).toFixed(1) })}</p>
      )}
    </div>
  );
}
