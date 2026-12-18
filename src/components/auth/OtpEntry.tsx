import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type ClipboardEvent, type FormEvent, type ReactNode } from 'react';
import { AuthIcon } from './AuthIcon';
import '@/styles/auth-design.css';

/** Kept for existing imports. 'error' covers both "wrong" and "expired" codes. */
export type OtpStatus = 'idle' | 'verifying' | 'success' | 'error';
type BoxState = 'idle' | 'verifying' | 'success' | 'wrong' | 'expired' | 'resent';

interface OtpEntryProps {
  /** Number of digit boxes. Default 6 (matches Supabase's default email OTP length). */
  length?: number;
  /**
   * Called once all boxes are filled (or when the person presses Verify). Return `{ success: true }` to play
   * the success animation, or `{ success: false, error }` to show the message. Throwing is treated the same
   * as returning `success: false`.
   */
  onVerify: (code: string) => Promise<{ success: boolean; error?: string }>;
  /** Called when the person asks to resend the code. */
  onResend: () => Promise<{ success: boolean; error?: string }>;
  /** Seconds before "Resend code" becomes clickable again. Default 45. */
  resendCooldownSeconds?: number;
  /**
   * Set to true to jump straight to the success animation without the user typing anything — e.g. when a
   * magic link was clicked in another tab on the same device and Supabase has already created a session.
   */
  externalSuccess?: boolean;
  /** Fired after the success animation has finished playing. Navigate here. */
  onSuccessSettled?: () => void;
  /** Optional status line shown under the boxes while idle. The design shows none by default. */
  idleHint?: string;
  autoFocus?: boolean;
  /** Label above the boxes. */
  label?: string;
  /** Extra centered actions rendered under "Resend code" (e.g. a back link). */
  children?: ReactNode;
}

const SUCCESS_SETTLE_MS = 1100;
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const toAsciiDigits = (s: string): string =>
  s
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/\D/g, '');

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function OtpEntry({
  length = 6,
  onVerify,
  onResend,
  resendCooldownSeconds = 45,
  externalSuccess = false,
  onSuccessSettled,
  idleHint = '',
  autoFocus = true,
  label = '6-digit code',
  children,
}: OtpEntryProps) {
  const uid = useId();
  const inputId = `${uid}-otp`;
  const msgId = `${uid}-otp-msg`;
  const [code, setCode] = useState('');
  const [state, setState] = useState<BoxState>('idle');
  const [message, setMessage] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(resendCooldownSeconds);
  const [resending, setResending] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const verifyingRef = useRef(false);
  const settledRef = useRef(false);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms));
  };
  useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout);
    },
    []
  );

  // Countdown for resend.
  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [secondsLeft]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settle = useCallback(() => {
    settledRef.current = false;
    later(() => {
      if (!settledRef.current) {
        settledRef.current = true;
        onSuccessSettled?.();
      }
    }, SUCCESS_SETTLE_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSuccessSettled]);

  const fail = useCallback((text: string, expired: boolean) => {
    setState(expired ? 'expired' : 'wrong');
    setMessage(text);
    setCode('');
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, []);

  const runVerify = useCallback(
    async (value: string) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      setState('verifying');
      setMessage('');
      try {
        const result = await onVerify(value);
        if (result.success) {
          setState('success');
          setMessage('Verified — signing you in…');
          settle();
        } else {
          const text = result.error || "That code isn't right — try again.";
          fail(text, /expired/i.test(text));
        }
      } catch {
        fail('Something went wrong verifying that code. Try again.', false);
      } finally {
        verifyingRef.current = false;
      }
    },
    [onVerify, settle, fail]
  );

  // External success (e.g. same-device magic link clicked in another tab).
  useEffect(() => {
    if (!externalSuccess || state === 'success') return undefined;
    setCode('•'.repeat(length));
    setState('success');
    setMessage('Verified — signing you in…');
    settle();
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSuccess]);

  const locked = state === 'verifying' || state === 'success';

  const apply = (raw: string) => {
    if (locked) return;
    const next = toAsciiDigits(raw).slice(0, length);
    if (state !== 'idle') {
      setState('idle');
      setMessage('');
    }
    setCode(next);
    if (next.length === length) void runVerify(next);
  };

  const onChange = (e: ChangeEvent<HTMLInputElement>) => apply(e.target.value);
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    apply(e.clipboardData.getData('text') || '');
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (locked) return;
    if (code.length === length) void runVerify(code);
    else inputRef.current?.focus();
  };

  const handleResend = async () => {
    if (secondsLeft > 0 || resending || locked) return;
    setResending(true);
    try {
      const result = await onResend();
      if (result.success) {
        setCode('');
        setState('resent');
        setMessage('New code sent — check your inbox');
        setSecondsLeft(resendCooldownSeconds);
        requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
      } else {
        setState('wrong');
        setMessage(result.error || "Couldn't resend the code. Try again shortly.");
      }
    } catch {
      setState('wrong');
      setMessage("Couldn't resend the code. Try again shortly.");
    } finally {
      setResending(false);
    }
  };

  const boxState: BoxState = state;
  const cur = Math.min(code.length, length - 1);
  const status: OtpStatus = state === 'verifying' ? 'verifying' : state === 'success' ? 'success' : state === 'wrong' || state === 'expired' ? 'error' : 'idle';

  const msgNode =
    state === 'wrong' ? (
      <span className="vk-err" role="alert">
        <AuthIcon name="alert" />
        <span>{message}</span>
      </span>
    ) : state === 'expired' ? (
      <span className="vk-err" role="alert">
        <AuthIcon name="clock" />
        <span>{message || 'This code has expired. Send a new one below.'}</span>
      </span>
    ) : state === 'success' ? (
      <span className="vk-okmsg">
        <AuthIcon name="check" />
        <span>{message}</span>
      </span>
    ) : state === 'verifying' ? (
      <span className="vk-help">Verifying…</span>
    ) : state === 'resent' ? (
      <span className="vk-okmsg">
        <AuthIcon name="check" />
        <span>{message}</span>
      </span>
    ) : idleHint ? (
      <span className="vk-help">{idleHint}</span>
    ) : null;

  return (
    <form className="vk-form vk-scope" data-otp-status={status} onSubmit={onSubmit} noValidate>
      <div className="vk-field">
        <label className="vk-lab" htmlFor={inputId}>
          {label}
        </label>
        <div className="vk-otp" data-st={boxState}>
          <input
            ref={inputRef}
            id={inputId}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={length}
            value={code}
            readOnly={locked}
            onChange={onChange}
            onPaste={onPaste}
            aria-invalid={state === 'wrong' || state === 'expired' ? true : undefined}
            aria-describedby={msgId}
          />
          <div className="vk-otp-boxes" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${length}, 1fr)` }}>
            {Array.from({ length }, (_, i) => (
              <span key={i} className={i === cur ? 'cur' : ''}>
                <b style={{ ['--i' as string]: i }}>{code[i] ?? ''}</b>
              </span>
            ))}
          </div>
          <i className="vk-otp-dot" aria-hidden="true" />
        </div>
        <p className="vk-otp-msg" id={msgId} role="status" aria-live="polite">
          {msgNode}
        </p>
      </div>

      <button
        type="submit"
        className="vk-btn pri"
        disabled={state === 'success'}
        aria-busy={state === 'verifying' || undefined}
        aria-disabled={state === 'verifying' || undefined}
      >
        {state === 'verifying' ? (
          <>
            <AuthIcon name="spin" className="vk-spin" />
            <span>Verifying…</span>
          </>
        ) : (
          <span>Verify</span>
        )}
      </button>

      <div className="vk-stack">
        <button
          type="button"
          className="vk-link-btn"
          onClick={handleResend}
          aria-disabled={secondsLeft > 0 || resending || undefined}
          style={secondsLeft > 0 ? { opacity: 0.7 } : undefined}
        >
          <span>{resending ? 'Sending…' : 'Resend code'}</span>{' '}
          <span className="vk-tn" dir="ltr">
            {secondsLeft > 0 ? formatClock(secondsLeft) : ''}
          </span>
        </button>
        {children}
      </div>
    </form>
  );
}
