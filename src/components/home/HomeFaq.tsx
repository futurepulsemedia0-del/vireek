import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Phone } from 'lucide-react';
import { useHomeFaqs, useHomeT } from '@/i18n/homeNamespace';
import { SARAH_PHONE_DISPLAY } from '@/lib/homeContent';
import { SARAH_PHONE } from '@/lib/site';
import { container, eyebrow, h2, sectionY, textLink } from './sectionStyles';

interface FaqRowProps {
  question: string;
  answer: string;
  open: boolean;
  onToggle: () => void;
}

/**
 * One disclosure card. The answer stays in the DOM (crawlable) and animates with a
 * 0fr → 1fr grid row, so no height is ever measured. `invisible` keeps a closed
 * answer out of the accessibility tree and tab order.
 */
function FaqRow({ question, answer, open, onToggle }: FaqRowProps) {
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
          className="focus-ring group flex min-h-[76px] w-full items-center justify-between gap-4 rounded-2xl px-5 py-5 text-start sm:gap-8 sm:px-7"
        >
          <span className="text-balance text-base font-semibold leading-snug text-text-primary sm:text-lg">
            {question}
          </span>
          <span
            aria-hidden="true"
            className={`relative h-9 w-9 shrink-0 rounded-full border transition-colors duration-200 motion-reduce:transition-none ${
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
          <p className="max-w-[65ch] text-pretty px-5 pb-6 text-base leading-relaxed text-text-secondary sm:px-7 sm:pb-7">
            {answer}
          </p>
        </div>
      </div>
    </li>
  );
}

/** "Still have a question?" card: sidebar on desktop, after the list on mobile. */
function ContactCard({ className }: { className: string }) {
  const { t } = useHomeT();
  const callLabel = t('faq.call', { defaultValue: 'Call Sarah' });

  return (
    <div className={`rounded-2xl border border-border p-6 ${className}`}>
      <p className="text-base leading-relaxed text-text-secondary">
        {t('faq.help', { defaultValue: 'Still have a question? Call Sarah or write to us.' })}
      </p>
      <a
        href={SARAH_PHONE}
        aria-label={`${callLabel}: ${SARAH_PHONE_DISPLAY}`}
        className="focus-ring mt-5 flex min-h-[56px] items-center justify-center gap-3 rounded-full bg-surface-inverse px-5 py-2 text-on-inverse transition-opacity hover:opacity-90"
      >
        <Phone size={18} aria-hidden="true" className="shrink-0" />
        <span className="flex flex-col text-start leading-tight">
          <span className="text-xs font-medium">{callLabel}</span>
          <span dir="ltr" className="text-base font-semibold tabular-nums">
            {SARAH_PHONE_DISPLAY}
          </span>
        </span>
      </a>
      <div className="mt-2 flex justify-center">
        <Link to="/contact" className={textLink}>
          {t('faq.contact', { defaultValue: 'Contact us' })}
        </Link>
      </div>
    </div>
  );
}

/** Same FAQ source as the FAQPage JSON-LD, so visitors and search engines read the same answers. */
export function HomeFaq() {
  const { t } = useHomeT();
  const faqs = useHomeFaqs();
  // Keyed by position so the open row survives a language switch. The first answer starts open.
  const [openRows, setOpenRows] = useState<ReadonlySet<number>>(() => new Set([0]));

  const toggle = (index: number) =>
    setOpenRows((prev) => {
      const next = new Set(prev);
      if (!next.delete(index)) next.add(index);
      return next;
    });

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className={`${sectionY} scroll-mt-24 border-t border-border`}
    >
      <div className={`${container} grid gap-10 lg:grid-cols-12 lg:gap-16`}>
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-28">
            <p className={eyebrow}>{t('faq.eyebrow')}</p>
            <h2 id="faq-heading" className={`${h2} text-balance lg:text-5xl`}>
              {t('faq.title')}
            </h2>
            <ContactCard className="mt-8 hidden lg:block" />
          </div>
        </div>

        <div className="lg:col-span-8">
          <ul className="flex flex-col gap-3">
            {faqs.map((f, i) => (
              <FaqRow
                key={f.q}
                question={f.q}
                answer={f.a}
                open={openRows.has(i)}
                onToggle={() => toggle(i)}
              />
            ))}
          </ul>

          <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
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
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link to="/security" className={textLink}>
                {t('faq.security')}
              </Link>
              <Link to="/privacy" className={textLink}>
                {t('faq.privacy')}
              </Link>
            </div>
          </div>

          <ContactCard className="mt-10 lg:hidden" />
        </div>
      </div>
    </section>
  );
}
