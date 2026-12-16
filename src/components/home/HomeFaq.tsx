import { Link } from 'react-router-dom';
import { ChevronDown, Phone } from 'lucide-react';
import { HOME_FAQS, SARAH_PHONE_DISPLAY } from '@/lib/homeContent';
import { SARAH_PHONE } from '@/lib/site';
import { eyebrow, h2, panel, sectionY, textLink, textLinkOnBlock, BLOCKS } from './sectionStyles';

/** Native <details> keeps this accessible, keyboard-operable and JS-free. Same HOME_FAQS feed the FAQPage JSON-LD. */
export function HomeFaq() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className={`${sectionY} scroll-mt-24 border-t border-border`}>
      <div className="mx-auto w-full max-w-3xl px-5 sm:px-6">
        <p className={eyebrow}>FAQ</p>
        <h2 id="faq-heading" className={h2}>Straight answers</h2>
        <div className="mt-8 space-y-3">
          {HOME_FAQS.map((f) => (
            <details key={f.q} className={`${panel} group open:border-accent-graphic`}>
              <summary className="focus-ring flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 text-start [&::-webkit-details-marker]:hidden">
                <span className="text-base font-semibold text-text-primary">{f.q}</span>
                <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-accent-graphic transition-transform motion-reduce:transition-none group-open:rotate-180" />
              </summary>
              <p className="px-5 pb-5 text-sm leading-relaxed text-text-secondary sm:text-base">{f.a}</p>
            </details>
          ))}
        </div>

        <div className={`mt-6 flex flex-col gap-3 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between ${BLOCKS.sky.box}`}>
          <p className="text-base font-semibold">Still have a question?</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href={SARAH_PHONE} className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded text-sm font-semibold underline underline-offset-4">
              <Phone size={15} aria-hidden="true" />
              <span dir="ltr">{SARAH_PHONE_DISPLAY}</span>
            </a>
            <Link to="/contact" className={textLinkOnBlock}>Contact us</Link>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-x-6">
          <Link to="/faq" className={textLink}>More questions</Link>
          <Link to="/security" className={textLink}>Security</Link>
          <Link to="/privacy" className={textLink}>Privacy</Link>
        </div>
      </div>
    </section>
  );
}
