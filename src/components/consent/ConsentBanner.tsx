import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Lock, X } from 'lucide-react';
import { motionClass, pressable } from '@/lib/ui/interaction';
import { useConsentT } from '@/i18n/consentNamespace';

export type BannerChoices = { analytics: boolean; marketing: boolean };
type OptionalCategory = keyof BannerChoices;

const OPTIONAL: readonly OptionalCategory[] = ['analytics', 'marketing'];

// Accept and Reject MUST render from the SAME class string: equal size, colour and contrast (asserted in ConsentManager.test.tsx).
const BTN = `focus-ring inline-flex min-h-[2.75rem] w-full items-center justify-center rounded-full px-5 py-2 text-center text-sm font-semibold leading-tight ${motionClass} ${pressable}`;
const BTN_EQUAL = `${BTN} bg-on-inverse text-surface-inverse hover:brightness-90`;
const BTN_OUTLINE = `${BTN} border border-border-inverse text-on-inverse hover:brightness-125`;
const LINK = 'focus-ring inline-flex min-h-touch items-center rounded text-xs underline underline-offset-4 opacity-75 transition-opacity hover:opacity-100 motion-reduce:transition-none';
const ROW = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-border-inverse py-2 last:border-b-0 lg:grid-cols-[14rem_minmax(0,1fr)_3.5rem] lg:gap-x-5 lg:py-2';

/* ---- Signal line: flat when a category is off, a voice wave when it is on. Decorative only. ---- */
const WAVE_FRAMES = 150; // about 2.5s at 60fps, then the line rests

function wavePath(amplitude: number, seed: number, phase: number): string {
  let d = '';
  for (let x = 0; x <= 400; x += 4) {
    const envelope = Math.pow(Math.max(0, Math.sin((Math.PI * x) / 400)), 1.4);
    const y = 26 + amplitude * envelope * 20 * (Math.sin(x / 9 + phase + seed) * 0.6 + Math.sin(x / 23 - phase * 0.7 + seed * 3) * 0.4);
    d += `${x ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
  }
  return d;
}
const FLAT = wavePath(0, 0, 0);

function prefersStillness(): boolean {
  if (document.documentElement.classList.contains('a11y-reduce-motion')) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function SignalLine({ on, seed }: { on: boolean; seed: number }) {
  const pathRef = useRef<SVGPathElement>(null);
  const amplitude = useRef(0);

  useEffect(() => {
    const path = pathRef.current;
    const target = on ? 1 : 0;
    if (!path || (target === 0 && amplitude.current === 0)) return undefined;

    if (prefersStillness()) {
      amplitude.current = target;
      path.setAttribute('d', wavePath(target, seed, WAVE_FRAMES / 14));
      return undefined;
    }

    let frame = 0;
    let id = 0;
    const tick = () => {
      frame += 1;
      const done = frame >= WAVE_FRAMES;
      amplitude.current = done ? target : amplitude.current + (target - amplitude.current) * 0.09;
      path.setAttribute('d', wavePath(amplitude.current, seed, frame / 14));
      if (!done) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [on, seed]);

  // The wrapper is deliberately not aria-hidden: screen reader mode in index.css removes [aria-hidden] nodes,
  // which would collapse this grid column.
  return (
    <div className="hidden min-w-0 lg:block">
      <svg viewBox="0 0 400 52" preserveAspectRatio="none" aria-hidden="true" focusable="false" className={`block h-8 w-full transition-colors motion-reduce:transition-none ${on ? 'text-accent' : 'text-on-inverse opacity-20'}`}>
        <path ref={pathRef} d={FLAT} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

interface Props {
  /** True during the exit animation (the manager unmounts the banner right after). */
  leaving: boolean;
  onAcceptAll: () => void;
  onReject: () => void;
  onCustomize: () => void;
  /** X button or Escape: NOT a consent decision. Optional cookies stay off. */
  onDismiss: () => void;
  /** Stores a per-category decision. When given, the optional lines get switches; without it they are read-only. */
  onSave?: (choices: BannerChoices) => void;
  /** Extra legal links for the visitor's region (regional legal pack). None = the banner is unchanged. */
  extraLinks?: ReadonlyArray<{ path: string; label: string }>;
}

/**
 * First-layer banner. Non-modal on purpose: it never blocks content, never traps focus and never
 * takes focus on its own (the manager announces it through a polite live region instead).
 * Fixed positioning => zero layout shift. Accept and Reject share one class string and equal grid
 * cells, so they are identical in size, style and contrast. The buttons stay outside the scroll areas,
 * so they are reachable without scrolling on short screens.
 */
export function ConsentBanner({ leaving, onAcceptAll, onReject, onCustomize, onDismiss, onSave, extraLinks }: Props) {
  const { t } = useConsentT();
  const ref = useRef<HTMLElement>(null);
  const [entered, setEntered] = useState(false);
  // Optional categories always start off (no pre-ticked boxes).
  const [choices, setChoices] = useState<BannerChoices>({ analytics: false, marketing: false });
  const [touched, setTouched] = useState(false);
  const [essentialLive, setEssentialLive] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setEntered(true);
      setEssentialLive(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Publish the banner height so floating launchers can lift themselves (see "Cookie banner" in index.css).
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const root = document.documentElement;
    // offsetHeight ignores the entrance transform.
    const publish = () => root.style.setProperty('--vk-consent-h', `${Math.ceil(el.offsetHeight) + 16}px`);
    publish();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(publish) : null;
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--vk-consent-h');
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onDismiss();
  };

  const toggle = (category: OptionalCategory) => {
    setChoices((current) => ({ ...current, [category]: !current[category] }));
    setTouched(true);
  };

  const show = entered && !leaving ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0';

  // Desktop needs a DEFINITE height (lg:h-...), not only max-height: otherwise the 1fr grid row can grow
  // past the banner and overflow-hidden clips the buttons.
  return (
    <section
      ref={ref}
      id="consent-banner"
      aria-label={t('banner.region')}
      aria-describedby="consent-banner-desc"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={`fixed inset-x-2 bottom-2 z-[70] flex max-h-[75dvh] flex-col overflow-hidden rounded-[1.75rem] border border-border-inverse bg-surface-inverse text-on-inverse shadow-elevation-4 outline-none transition duration-500 ease-out motion-reduce:transition-none sm:inset-x-4 sm:bottom-4 md:mx-auto md:max-w-[46rem] lg:bottom-6 lg:grid lg:h-[min(23.5rem,calc(100dvh-3rem))] lg:max-h-none lg:max-w-[62rem] lg:grid-cols-[18rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_auto] lg:rounded-[2rem] print:hidden ${show}`}
    >
      <button type="button" onClick={onDismiss} aria-label={t('banner.close')} className="focus-ring absolute end-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-surface-inverse text-on-inverse hover:brightness-125 lg:end-3 lg:top-3">
        <X size={18} aria-hidden="true" />
      </button>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:contents">
        <div className="px-5 pt-4 lg:row-span-2 lg:flex lg:min-h-0 lg:flex-col lg:overflow-y-auto lg:border-e lg:border-border-inverse lg:px-7 lg:pb-5 lg:pt-7">
          <h2 id="consent-banner-title" className="break-words pe-12 text-[1.375rem] font-semibold leading-[1.05] tracking-[-0.04em] rtl:leading-tight rtl:tracking-normal lg:pe-0 lg:text-[clamp(1.625rem,4.5vh,2.25rem)]">
            {t('banner.title')}
          </h2>
          <p id="consent-banner-desc" className="mt-2 max-w-[44ch] text-[0.8125rem] leading-relaxed opacity-75 lg:mt-3">
            {t('banner.body')}
          </p>
          <div className="flex flex-wrap gap-x-5 lg:mt-auto lg:pt-3">
            <Link to="/privacy" className={LINK}>{t('banner.privacy')}</Link>
            <Link to="/cookies" className={LINK}>{t('banner.cookies')}</Link>
            {extraLinks?.map((link) => (
              <Link key={link.path} to={link.path} className={LINK}>{link.label}</Link>
            ))}
          </div>
        </div>

        <ul className="px-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-7 lg:pt-12">
          <li className={ROW}>
            <div>
              <p className="text-[0.9375rem] font-semibold">{t('banner.essential')}</p>
              <p className="text-xs leading-snug opacity-70">{t('banner.essentialHint')}</p>
              <p className="mt-0.5 text-xs font-semibold">{t('banner.alwaysOn')}</p>
            </div>
            <SignalLine on={essentialLive} seed={0} />
            {/* Visual only: essential cookies cannot be switched off, so this is not a control. */}
            <span aria-hidden="true" className="flex h-11 w-14 cursor-not-allowed items-center justify-self-end">
              <span className="flex h-8 w-14 items-center rounded-full border border-accent bg-accent p-[3px] opacity-60">
                <span className="ms-6 flex h-6 w-6 items-center justify-center rounded-full bg-on-accent text-accent-fill">
                  <Lock size={12} strokeWidth={2.5} />
                </span>
              </span>
            </span>
          </li>
          {OPTIONAL.map((category, index) => (
            <li key={category} className={ROW}>
              <div>
                <p id={`consent-banner-${category}`} className="text-[0.9375rem] font-semibold">{t(`banner.${category}`)}</p>
                <p id={`consent-banner-${category}-hint`} className="text-xs leading-snug opacity-70">{t(`banner.${category}Hint`)}</p>
              </div>
              <SignalLine on={choices[category]} seed={(index + 1) * 2.1} />
              {onSave ? (
                // 44px hit area around a 32px track (index.css forces min-height: 44px on phone buttons).
                <button
                  type="button"
                  role="switch"
                  aria-checked={choices[category]}
                  aria-labelledby={`consent-banner-${category}`}
                  aria-describedby={`consent-banner-${category}-hint`}
                  onClick={() => toggle(category)}
                  className="focus-ring flex h-11 w-14 items-center justify-self-end rounded-full"
                >
                  <span className={`flex h-8 w-14 items-center rounded-full border p-[3px] transition-colors motion-reduce:transition-none ${choices[category] ? 'border-accent bg-accent' : 'border-on-inverse'}`}>
                    <span className={`h-6 w-6 rounded-full transition-all motion-reduce:transition-none ${choices[category] ? 'ms-6 bg-on-accent' : 'ms-0 bg-on-inverse'}`} />
                  </span>
                </button>
              ) : (
                <span className="justify-self-end text-end text-xs font-semibold opacity-70">{t('banner.off')}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border-inverse px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:col-start-2 lg:px-7 lg:pb-5 lg:pt-3">
        <button type="button" onClick={onReject} className={BTN_EQUAL}>{t('banner.reject')}</button>
        <button type="button" onClick={onAcceptAll} className={BTN_EQUAL}>{t('banner.accept')}</button>
        <button
          type="button"
          onClick={onSave && touched ? () => onSave(choices) : onCustomize}
          className={`${BTN_OUTLINE} col-span-2 sm:col-span-1 sm:min-w-[11rem]`}
        >
          {onSave && touched ? t('banner.save') : t('banner.customize')}
        </button>
      </div>
    </section>
  );
}
