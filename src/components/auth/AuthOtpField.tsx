import { forwardRef, useId, type ClipboardEvent } from 'react';
import '@/styles/auth-design.css';

const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC = '٠١٢٣٤٥٦٧٨٩';
const ascii = (s: string) =>
  s
    .replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC.indexOf(d)))
    .replace(/\D/g, '');

/**
 * Controlled six-box code field (same look as <OtpEntry/>) for screens that have their own Verify button,
 * e.g. the two-factor challenge. One real input underneath → paste, autofill and screen readers work.
 */
export const AuthOtpField = forwardRef<
  HTMLInputElement,
  {
    label: string;
    value: string;
    onChange: (digits: string) => void;
    id?: string;
    name?: string;
    length?: number;
    disabled?: boolean;
    busy?: boolean;
    error?: string;
  }
>(({ label, value, onChange, id, name, length = 6, disabled, busy, error }, ref) => {
  const uid = useId();
  const inputId = id ?? `${uid}-otp`;
  const msgId = `${inputId}-msg`;
  const cur = Math.min(value.length, length - 1);
  const st = error ? 'wrong' : busy ? 'verifying' : 'idle';
  const set = (raw: string) => onChange(ascii(raw).slice(0, length));
  return (
    <div className="vk-field vk-scope">
      <label className="vk-lab" htmlFor={inputId}>
        {label}
      </label>
      <div className="vk-otp" data-st={st}>
        <input
          ref={ref}
          id={inputId}
          name={name}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={length}
          value={value}
          disabled={disabled}
          readOnly={busy}
          onChange={(e) => set(e.target.value)}
          onPaste={(e: ClipboardEvent<HTMLInputElement>) => {
            e.preventDefault();
            set(e.clipboardData.getData('text') || '');
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={msgId}
        />
        <div className="vk-otp-boxes" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${length}, 1fr)` }}>
          {Array.from({ length }, (_, i) => (
            <span key={i} className={i === cur ? 'cur' : ''}>
              <b style={{ ['--i' as string]: i }}>{value[i] ?? ''}</b>
            </span>
          ))}
        </div>
      </div>
      <p className="vk-otp-msg" id={msgId} role="status" aria-live="polite">
        {error ? <span className="vk-err">{error}</span> : null}
      </p>
    </div>
  );
});
AuthOtpField.displayName = 'AuthOtpField';
