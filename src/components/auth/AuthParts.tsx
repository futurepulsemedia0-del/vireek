import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { VireekMark } from '@/components/brand/VireekMark';
import { Logo } from '@/components/brand/Logo';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { AuthIcon, type AuthIconName } from './AuthIcon';
import { StartList, StoryPanelMark, TidePanel, useAuthReducedMotion } from './AuthPanels';
import { LoginVideoPanel } from './AuthKaleidoscope';
import '@/styles/auth-design.css';

/* ------------------------------------------------------------------ */
/*  Shared logo                                                        */
/* ------------------------------------------------------------------ */

export function AuthLogo({ size = 22, className = '' }: { size?: number; className?: string }) {
  // Same component + variant as the dashboard header (DashboardNav). Inline SVG that follows the
  // --text-primary / --accent-graphic tokens, so it is readable in light AND dark.
  return <Logo variant="wordmark" size={size} className={className} decorative />;
}

/* ------------------------------------------------------------------ */
/*  Google icon                                                        */
/* ------------------------------------------------------------------ */

export function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path fill="rgb(var(--info-graphic))" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="rgb(var(--success-graphic))" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="rgb(var(--warning-graphic))" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="rgb(var(--danger-graphic))" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Layout primitives                                                  */
/* ------------------------------------------------------------------ */

/** `<bdi dir="ltr">` — keeps e-mails / phone numbers readable inside RTL sentences. */
export function AuthLtr({ children }: { children: ReactNode }) {
  return <bdi dir="ltr">{children}</bdi>;
}

/** Heading block: optional icon badge, h1, optional sub-line. */
export function AuthHead({ title, sub, badge }: { title: ReactNode; sub?: ReactNode; badge?: AuthIconName }) {
  return (
    <header className="vk-head">
      {badge && (
        <div className="vk-badge">
          <AuthIcon name={badge} />
        </div>
      )}
      <h1>{title}</h1>
      {sub ? <p>{sub}</p> : null}
    </header>
  );
}

/** Centered single-purpose step (verify e-mail, link sent, forgot password …). */
export function AuthStep({ children, role, ariaLive }: { children: ReactNode; role?: 'status'; ariaLive?: 'polite' }) {
  return (
    <div className="vk-step" role={role} aria-live={ariaLive}>
      {children}
    </div>
  );
}

/** Vertically stacked, horizontally centered actions. */
export function AuthStack({ children }: { children: ReactNode }) {
  return <div className="vk-stack">{children}</div>;
}

export function AuthFoot({ children }: { children: ReactNode }) {
  return <div className="vk-foot">{children}</div>;
}

export function AuthSpinner() {
  return <AuthIcon name="spin" className="vk-spin" />;
}

/** Full-width button / link-as-button. `pri` = the one primary action on the screen. */
export function AuthButton({
  children,
  to,
  onClick,
  icon,
  pri = false,
  busy = false,
  busyLabel,
  disabled = false,
  type = 'button',
  id,
}: {
  children: ReactNode;
  to?: string;
  onClick?: () => void;
  icon?: ReactNode;
  pri?: boolean;
  busy?: boolean;
  busyLabel?: ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit';
  id?: string;
}) {
  const cls = `vk-btn${pri ? ' pri' : ''}`;
  if (to && !disabled) {
    return (
      <Link to={to} className={cls} id={id}>
        {icon}
        <span>{children}</span>
      </Link>
    );
  }
  return (
    <button
      type={type}
      id={id}
      className={cls}
      onClick={busy ? undefined : onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
    >
      {busy ? (
        <>
          <AuthSpinner />
          <span>{busyLabel ?? children}</span>
        </>
      ) : (
        <>
          {icon}
          <span>{children}</span>
        </>
      )}
    </button>
  );
}

/** Text-style action. Renders a router <Link> when `to` is given, otherwise a <button>. */
export function AuthLinkButton({
  children,
  to,
  onClick,
  icon,
  disabled,
  id,
  ...rest
}: {
  children: ReactNode;
  to?: string;
  onClick?: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  id?: string;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'onClick' | 'href'>) {
  if (to) {
    return (
      <Link to={to} className="vk-link-btn" id={id} {...rest}>
        {icon}
        <span>{children}</span>
      </Link>
    );
  }
  return (
    <button type="button" className="vk-link-btn" id={id} onClick={onClick} disabled={disabled}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

/** "← Back" action (button or link). */
export function AuthBackLink({ onClick, to, label = 'Back' }: { onClick?: () => void; to?: string; label?: string }) {
  return (
    <AuthLinkButton to={to} onClick={onClick} icon={<AuthIcon name="back" className="dir" />}>
      {label}
    </AuthLinkButton>
  );
}

/* ------------------------------------------------------------------ */
/*  Input field                                                        */
/* ------------------------------------------------------------------ */

type AuthInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  /** Kept for call-site compatibility; the design has no leading icon. */
  icon?: ReactNode;
  error?: string;
  touched?: boolean;
  isValid?: boolean;
  showPasswordToggle?: boolean;
  /** Localised accessible names for the show/hide-password button. */
  toggleLabels?: { show: string; hide: string };
  hint?: ReactNode;
  /** Show the green check once `isValid` (the design uses it on e-mail fields). */
  check?: boolean;
};
/** True on phones/tablets (primary pointer is a finger). Auto-focusing there pops the keyboard over the form on load. */
const isTouchPrimary = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const LTR_TYPES = new Set(['email', 'password', 'tel', 'url']);

export const AuthInput = forwardRef<HTMLInputElement, AuthInputProps>(
  (
    {
      label,
      icon: _icon,
      error,
      touched,
      isValid,
      showPasswordToggle,
      toggleLabels,
      hint,
      check,
      type = 'text',
      id,
      className = '',
      dir,
      'aria-describedby': describedByProp,
      autoFocus,
      ...props
    },
    ref
  ) => {
    const [showPw, setShowPw] = useState(false);
    const showError = !!error && touched;
    const hintId = hint && !showError ? `${id}-hint` : undefined;
    const describedBy = [describedByProp, showError ? `${id}-error` : undefined, hintId].filter(Boolean).join(' ') || undefined;
    const inputType = showPasswordToggle ? (showPw ? 'text' : 'password') : type;
    const checkOn = !!check && !!isValid && !showError;

    return (
      <div className="vk-field">
        <label htmlFor={id}>{label}</label>
        <div className="vk-input">
          <input
            ref={ref}
            id={id}
            type={inputType}
            className={className || undefined}
            dir={dir ?? (LTR_TYPES.has(type) ? 'ltr' : undefined)}
            aria-invalid={showError || undefined}
            aria-describedby={describedBy}
            autoFocus={autoFocus && !isTouchPrimary()}
            {...(type === 'email' ? { inputMode: 'email' as const, autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})}
            {...props}
          />
          {showPasswordToggle && (
            <button
              type="button"
              className="vk-adorn"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? (toggleLabels?.hide ?? 'Hide password') : (toggleLabels?.show ?? 'Show password')}
              aria-pressed={showPw}
            >
              <AuthIcon name={showPw ? 'eyeoff' : 'eye'} />
            </button>
          )}
          {check && !showPasswordToggle && (
            <span className={`vk-adorn ok${checkOn ? ' on' : ''}`} aria-hidden="true">
              <AuthIcon name="check" />
            </span>
          )}
        </div>
        {showError && (
          <p className="vk-err" id={`${id}-error`} role="alert">
            <AuthIcon name="alert" />
            <span>{error}</span>
          </p>
        )}
        {hintId && (
          <div className="vk-help" id={hintId}>
            {hint}
          </div>
        )}
      </div>
    );
  }
);

AuthInput.displayName = 'AuthInput';

/** Password strength: level 0 (empty) … 3. */
export function AuthStrengthMeter({ level, labels }: { level: 0 | 1 | 2 | 3; labels?: readonly [string, string, string] }) {
  const l = labels ?? (['Weak', 'Medium', 'Strong'] as const);
  return (
    <div className="vk-meter" data-s={level}>
      <i />
      <i />
      <i />
      <b aria-live="polite">{level ? l[level - 1] : ''}</b>
    </div>
  );
}

/** Live password-rule checklist. */
export function AuthRuleList({ rules, id }: { rules: ReadonlyArray<{ met: boolean; label: string }>; id?: string }) {
  return (
    <ul className="vk-list" aria-live="polite" id={id}>
      {rules.map(({ met, label }) => (
        <li key={label} className={met ? 'on' : ''}>
          <AuthIcon name={met ? 'check' : 'dot'} />
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}

/** Checkbox row. */
export function AuthCheck({
  id,
  checked,
  onChange,
  children,
  error,
  errorId,
}: {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  error?: string;
  errorId?: string;
}) {
  return (
    <div>
      <label className="vk-check">
        <input
          type="checkbox"
          id={id}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : undefined}
        />
        <span>{children}</span>
      </label>
      {error && (
        <p className="vk-err" id={errorId} role="alert">
          <AuthIcon name="alert" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

/** "Other ways to sign in" disclosure. */
export function AuthMore({ summary, children, defaultOpen }: { summary: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="vk-more" open={defaultOpen}>
      <summary>
        {summary}
        <AuthIcon name="down" />
      </summary>
      <div>{children}</div>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/*  Auth shell — the door layout                                       */
/* ------------------------------------------------------------------ */

/** 'sky' is the legacy name of 'topo' (the clouds were replaced by the contour map) and is kept as an alias. */
export type AuthVariant = 'quiet' | 'topo' | 'sky' | 'tide' | 'story';

/** Phones / tablets: show the video banner above the login form (login only). Set to false to turn it off. */
const AUTH_TOPO_ON_SMALL_SCREENS = true;

/**
 * variant
 *   'topo'  — sign-in / SSO: live contour map inside the arch (desktop); a faint copy behind the form on phones / tablets
 *             ('sky' is accepted as an alias)
 *   'tide'  — sign-up: water scene with the big animated mark
 *   'story' — invite: "from a missed call to a booked job" + getting-started card
 *   'quiet' — everything else (forgot / reset / verify / MFA): mark above the form
 * loop      — the mark keeps cycling (sign-in / sign-up first step only)
 * topEnd    — optional control pinned to the top-end corner (e.g. <ThemeToggle/>)
 * side / formMark — legacy props, accepted and ignored.
 */
export function AuthShell({
  children,
  variant = 'quiet',
  loop = false,
  topEnd,
}: {
  children: ReactNode;
  variant?: AuthVariant;
  loop?: boolean;
  topEnd?: ReactNode;
  side?: ReactNode;
  formMark?: boolean;
}) {
  const desk = useMediaQuery('(min-width: 1024px)');
  const rm = useAuthReducedMotion();
  const appRef = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<'tiny' | 'short' | 'full'>('full');

  useEffect(() => {
    const app = appRef.current;
    if (!app) return undefined;
    const measure = () => {
      const real = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      const height = Math.min(app.clientHeight || real, real);
      setH(height < 560 ? 'tiny' : height < 640 ? 'short' : 'full');
    };
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, []);

  const lay = desk ? 'desk' : 'stack';
  const v: AuthVariant = variant === 'sky' ? 'topo' : variant;
  const kind = v === 'topo' || v === 'tide' ? 'film' : v === 'story' ? 'story' : 'quiet';
  const saveData = typeof navigator !== 'undefined' && !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const showSmallTopo = !desk && v === 'topo' && AUTH_TOPO_ON_SMALL_SCREENS && !saveData;
  /* sign-in (topo): no mark above the form on phones / tablets, only the video banner above the heading */
  const showMarkInColumn = (!desk || kind === 'quiet') && v !== 'topo';

  return (
    <div ref={appRef} className="vk-app" data-h={h} data-rm={rm ? '' : undefined}>
      <div className="vk-scroll">
        <div className={`vk-shell vk-door vk-k-${kind}${v === 'tide' ? ' vk-k-sign' : ''}`} data-lay={lay}>
          {desk && (
            <div className="vk-doors" aria-hidden="true">
              <i />
              <i />
            </div>
          )}
          <main className="vk-col">
            <Link to="/" aria-label="Vireek" className="vk-logo">
              <AuthLogo size={24} />
            </Link>
            {topEnd ? <div className="vk-theme">{topEnd}</div> : null}
            <div className="vk-center">
              {showSmallTopo && <LoginVideoPanel banner />}
              {showMarkInColumn && (
                <div className="vk-markslot" data-hero={loop ? '' : undefined}>
                  <VireekMark
                    key={`${loop}-${rm}`}
                    size={240}
                    animated={!rm}
                    intro="once"
                    interactive={!rm}
                    loop={loop}
                    decorative
                  />
                </div>
              )}
              {children}
            </div>
          </main>
          {desk && kind === 'film' && (
            <aside className="vk-panel vk-side-b only">
              <div className="vk-arch">{v === 'tide' ? <TidePanel /> : <LoginVideoPanel />}</div>
            </aside>
          )}
          {desk && kind === 'story' && (
            <>
              <aside className="vk-panel vk-side-a">
                <div className="vk-story">
                  <StoryPanelMark />
                  <h2>From a missed call to a booked job</h2>
                </div>
              </aside>
              <aside className="vk-panel vk-side-b">
                <div className="vk-story">
                  <div className="vk-gs">
                    <StartList />
                  </div>
                </div>
              </aside>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Banner (error / success / info)                                    */
/* ------------------------------------------------------------------ */

export function AuthBanner({
  type,
  message,
  onDismiss,
}: {
  type: 'error' | 'success' | 'info';
  message: ReactNode;
  onDismiss?: () => void;
}) {
  const kind = type === 'error' ? 'bad' : type === 'success' ? 'ok' : 'info';
  const rm = useReducedMotion();
  return (
    <motion.div
      initial={rm ? false : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={rm ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: rm ? 0 : 0.2 }}
      style={{ overflow: 'hidden' }}
    >
      <div className={`vk-banner ${kind}`} role={type === 'error' ? 'alert' : 'status'}>
        <AuthIcon name={type === 'error' ? 'alert' : type === 'success' ? 'check' : 'offline'} />
        <span>{message}</span>
        {onDismiss && (
          <button type="button" className="vk-banner-x" onClick={onDismiss} aria-label="Dismiss">
            <AuthIcon name="close" />
          </button>
        )}
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/*  Divider / Google / Submit / Legal                                  */
/* ------------------------------------------------------------------ */

export function AuthDivider({ label = 'or' }: { label?: string }) {
  return <div className="vk-or">{label}</div>;
}

export function GoogleButton({
  onClick,
  loading,
  disabled,
  label,
}: {
  onClick: () => void;
  loading: boolean;
  disabled: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      className="vk-btn"
      onClick={loading ? undefined : onClick}
      disabled={disabled && !loading}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
    >
      {loading ? (
        <>
          <AuthSpinner />
          <span>Connecting…</span>
        </>
      ) : (
        <>
          <GoogleIcon />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

export function AuthSubmitButton({
  loading,
  disabled,
  label,
  loadingLabel,
}: {
  loading: boolean;
  disabled: boolean;
  label: string;
  loadingLabel: string;
}) {
  return (
    <button
      type="submit"
      className="vk-btn pri"
      disabled={!loading && disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
    >
      {loading ? (
        <>
          <AuthSpinner />
          <span>{loadingLabel}</span>
        </>
      ) : (
        <span>{label}</span>
      )}
    </button>
  );
}

export function AuthLegalLine() {
  return (
    <p className="vk-legal">
      By continuing, you agree to our <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link>.
    </p>
  );
}

/* ------------------------------------------------------------------ */
/*  Step transition                                                    */
/* ------------------------------------------------------------------ */

export function AuthStepTransition({ stepKey, children }: { stepKey: string; children: ReactNode }) {
  const rm = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={stepKey}
        initial={rm ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={rm ? { opacity: 0 } : { opacity: 0 }}
        transition={{ duration: rm ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ */
/*  Icon badge (kept for call sites that pass their own icon node)     */
/* ------------------------------------------------------------------ */

export function AuthIconBadge({ icon }: { icon: ReactNode }) {
  return <div className="vk-badge">{icon}</div>;
}
