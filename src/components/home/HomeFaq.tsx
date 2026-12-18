import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, Phone } from 'lucide-react';
import { useHomeFaqs, useHomeT } from '@/i18n/homeNamespace';
import { SARAH_PHONE_DISPLAY, type FaqItem } from '@/lib/homeContent';
import { SARAH_PHONE } from '@/lib/site';
import { container, eyebrow, h2, sectionY, textLink } from './sectionStyles';

/**
 * Homepage FAQ, built to keep the page short.
 *  - Desktop (lg+): master–detail. Questions form a vertical tablist; every answer is stacked in ONE grid cell and only
 *    cross-fades, so the panel is as tall as the longest answer and nothing below it ever jumps.
 *  - Mobile: single-open accordion (0fr → 1fr grid row, no height measuring).
 * All answers stay in the DOM (crawlable); closed ones are `invisible`, so they leave the a11y tree and the tab order.
 * Same FAQ source as the FAQPage JSON-LD. Logical (start/end) classes keep it correct in RTL locales.
 */

function CallButton({ className = '' }: { className?: string }) {
  const { t } = useHomeT();
  const callLabel = t('faq.call', { defaultValue: 'Call Sarah' });
  return (
    <a
      href={SARAH_PHONE}
      aria-label={`${callLabel}: ${SARAH_PHONE_DISPLAY}`}
      className={`focus-ring flex min-h-[56px] items-center justify-center gap-3 rounded-full bg-surface-inverse px-6 py-2 text-on-inverse transition-opacity hover:opacity-90 motion-reduce:transition-none ${className}`}
    >
      <Phone size={18} aria-hidden="true" className="shrink-0" />
      <span className="flex flex-col text-start leading-tight">
        <span className="text-xs font-medium">{callLabel}</span>
        <span dir="ltr" className="text-base font-semibold tabular-nums">
          {SARAH_PHONE_DISPLAY}
        </span>
      </span>
    </a>
  );
}

/** "Still have a question?" card: shown after the accordion on mobile only. */
function ContactCard({ className = '' }: { className?: string }) {
  const { t } = useHomeT();
  return (
    <div className={`rounded-2xl border border-border p-6 ${className}`}>
      <p className="text-base leading-relaxed text-text-secondary">
        {t('faq.help', { defaultValue: 'Still have a question? Call Sarah or write to us.' })}
      </p>
      <CallButton className="mt-5 w-full" />
      <div className="mt-2 flex justify-center">
        <Link to="/contact" className={textLink}>
          {t('faq.contact', { defaultValue: 'Contact us' })}
        </Link>
      </div>
    </div>
  );
}

function FaqLinks({ className = '' }: { className?: string }) {
  const { t } = useHomeT();
  return (
    <div className={`flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6 ${className}`}>
      <Link
        to="/faq"
        className="focus-ring group inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border px-5 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-tertiary motion-reduce:transition-none"
      >
        {t('faq.more')}
        <ArrowRight
          size={14}
          aria-hidden="true"
          className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
        />
      </Link>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <Link to="/security" className={textLink}>
          {t('faq.security')}
        </Link>
        <Link to="/privacy" className={textLink}>
          {t('faq.privacy')}
        </Link>
      </div>
    </div>
  );
}

/** Mobile: one disclosure row. */
function AccordionRow({
  question,
  answer,
  open,
  onToggle,
}: {
  question: string;
  answer: string;
  open: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  const panelId = `${id}-a`;
  const bar =
    'absolute left-1/2 top-1/2 h-[1.5px] w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current';

  return (
    <li
      className={`rounded-2xl border border-border transition-colors duration-300 motion-reduce:transition-none ${
        open ? 'bg-bg-tertiary' : 'hover:bg-bg-tertiary'
      }`}
    >
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="focus-ring group flex min-h-[60px] w-full items-center justify-between gap-4 rounded-2xl px-4 py-3.5 text-start sm:px-6"
        >
          <span className="text-balance text-base font-semibold leading-snug text-text-primary">{question}</span>
          <span
            aria-hidden="true"
            className={`relative h-8 w-8 shrink-0 rounded-full border transition-colors duration-200 motion-reduce:transition-none ${
              open
                ? 'border-surface-inverse bg-surface-inverse text-on-inverse'
                : 'border-border text-text-primary group-hover:border-surface-inverse'
            }`}
          >
            <span className={bar} />
            <span
              className={`${bar} transition-transform duration-300 motion-reduce:transition-none ${
                open ? 'rotate-0' : 'rotate-90'
              }`}
            />
          </span>
        </button>
      </h3>
      <div
        id={panelId}
        className={`grid transition-[grid-template-rows,visibility,opacity] duration-300 ease-out motion-reduce:transition-none ${
          open ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <p className="max-w-[65ch] text-pretty px-4 pb-5 text-base leading-relaxed text-text-secondary sm:px-6">
            {answer}
          </p>
        </div>
      </div>
    </li>
  );
}

const FAQ_TAB_ON = "border-border bg-bg-tertiary text-text-primary before:absolute before:inset-y-3 before:start-0 before:w-[3px] before:rounded-full before:bg-surface-inverse before:content-['']"; // surface-ok: before: is an empty 3px indicator bar (content-''), it carries no text

/** Desktop: vertical tabs (WAI-ARIA tabs pattern, arrow keys + Home/End) and one fixed-height answer panel. */
function FaqSplit({
  faqs,
  active,
  onSelect,
}: {
  faqs: readonly FaqItem[];
  active: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useHomeT();
  const uid = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = faqs.length - 1;
    let next: number;
    switch (e.key) {
      case 'ArrowDown':
        next = active >= last ? 0 : active + 1;
        break;
      case 'ArrowUp':
        next = active <= 0 ? last : active - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    onSelect(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
      <div
        role="tablist"
        aria-orientation="vertical"
        aria-label={t('faq.title')}
        onKeyDown={onKeyDown}
        className="flex flex-col gap-1.5 lg:col-span-5"
      >
        {faqs.map((f, i) => {
          const on = i === active;
          return (
            <button
              key={f.q}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-t${i}`}
              aria-selected={on}
              aria-controls={`${uid}-p${i}`}
              tabIndex={on ? 0 : -1}
              onClick={() => onSelect(i)}
              className={`focus-ring group relative flex min-h-[52px] w-full items-center justify-between gap-4 rounded-xl border px-5 py-2.5 text-start transition-colors duration-200 motion-reduce:transition-none ${
                on
                  ? FAQ_TAB_ON
                  : 'border-transparent text-text-secondary hover:bg-bg-tertiary hover:text-text-primary'
              }`}
            >
              <span className={`text-pretty text-[0.9375rem] leading-snug ${on ? 'font-semibold' : 'font-medium'}`}>
                {f.q}
              </span>
              <ChevronRight
                size={16}
                aria-hidden="true"
                className={`shrink-0 transition-opacity duration-200 motion-reduce:transition-none rtl:-scale-x-100 ${
                  on ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
                }`}
              />
            </button>
          );
        })}
      </div>

      <div className="flex flex-col rounded-2xl border border-border bg-bg-secondary p-8 lg:col-span-7 xl:p-10">
        <div className="grid flex-1 content-start">
          {faqs.map((f, i) => {
            const on = i === active;
            return (
              <div
                key={f.q}
                role="tabpanel"
                id={`${uid}-p${i}`}
                aria-labelledby={`${uid}-t${i}`}
                tabIndex={on ? 0 : undefined}
                className={`focus-ring col-start-1 row-start-1 rounded-lg transition-[opacity,visibility] duration-200 motion-reduce:transition-none ${
                  on ? 'visible opacity-100' : 'invisible opacity-0'
                }`}
              >
                <h3 className="text-balance font-display text-2xl font-semibold leading-snug tracking-tight text-text-primary xl:text-3xl">
                  {f.q}
                </h3>
                <p className="mt-4 max-w-[60ch] text-pretty text-lg leading-relaxed text-text-secondary">{f.a}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col gap-4 border-t border-border pt-6 xl:flex-row xl:items-center xl:justify-between">
          <p className="max-w-[28ch] text-base leading-relaxed text-text-secondary">
            {t('faq.help', { defaultValue: 'Still have a question? Call Sarah or write to us.' })}
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <CallButton />
            <Link to="/contact" className={textLink}>
              {t('faq.contact', { defaultValue: 'Contact us' })}
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

export function HomeFaq() {
  const { t } = useHomeT();
  const faqs = useHomeFaqs();
  // Keyed by position so the open row survives a language switch. The first answer starts open.
  const [active, setActive] = useState<number | null>(0);
  const current = active !== null && active < faqs.length ? active : null;

  return (
    <section id="faq" aria-labelledby="faq-heading" className={`${sectionY} scroll-mt-24 border-t border-border`}>
      <div className={container}>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className={eyebrow}>{t('faq.eyebrow')}</p>
            <h2 id="faq-heading" className={`${h2} text-balance lg:text-5xl`}>
              {t('faq.title')}
            </h2>
          </div>
          <FaqLinks className="hidden lg:flex" />
        </div>

        <ul className="mt-8 flex flex-col gap-2 lg:hidden">
          {faqs.map((f, i) => (
            <AccordionRow
              key={f.q}
              question={f.q}
              answer={f.a}
              open={current === i}
              onToggle={() => setActive(current === i ? null : i)}
            />
          ))}
        </ul>

        <div className="mt-12 hidden lg:grid lg:grid-cols-12 lg:gap-8 xl:gap-12">
          <FaqSplit faqs={faqs} active={current ?? 0} onSelect={setActive} />
        </div>

        <FaqLinks className="mt-8 flex lg:hidden" />
        <ContactCard className="mt-10 lg:hidden" />
      </div>
    </section>
  );
}
