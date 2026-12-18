import { ArrowRight, Check, ChevronDown, LifeBuoy, Lock, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { FOUNDING_OFFER, TRIAL, foundingPlans } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { container, BLOCKS } from './sectionStyles';

const PERK_ICONS = [Lock, Sparkles, LifeBuoy, Check] as const;

/** Soft brand light in the corner. A plain gradient, not a blurred layer, so it costs nothing while scrolling. */
const GLOW = { backgroundImage: 'radial-gradient(circle at 100% 0%, rgb(var(--cta-fill) / 0.32), transparent 55%)' } as const;

/**
 * Founding-customer program. No testimonials, logos or customer metrics.
 * Renders the concrete offer from homeContent.FOUNDING_OFFER; if it is null, falls back to an honest
 * "early product" message (the previous behaviour).
 *
 * Layout: on phones the order is offer → price → button → perks, so the decision is reached before the detail.
 * Perks show as short titles; the explanations sit behind one tap. From sm up they are shown in full.
 */
export function FoundingProgram() {
  if (!FOUNDING_OFFER) return <EarlyFallback />;

  const plans = foundingPlans();
  const perks = [...FOUNDING_OFFER.perks, { title: 'Zero risk', body: `${TRIAL.days}-day free trial first. No contract, cancel anytime.` }];

  return (
    <section id="founding" aria-labelledby="founding-heading" className="border-t border-border py-10 sm:py-14 lg:py-16">
      <div className={container}>
        <div className={`relative isolate overflow-hidden rounded-2xl p-5 sm:p-8 lg:p-12 ${BLOCKS.ink.box}`}>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={GLOW} />

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-x-12 lg:gap-y-8">
            {/* Offer */}
            <div className="min-w-0 lg:col-start-1 lg:row-start-1">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                Founding customers · first {FOUNDING_OFFER.spots} businesses
              </p>
              <h2 id="founding-heading" className="mt-4 font-display text-2xl font-semibold leading-tight tracking-tight sm:text-3xl lg:text-4xl">
                Be one of our first {FOUNDING_OFFER.spots}. Pay founding prices for as long as you stay.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-on-inverse-muted sm:text-base">{FOUNDING_OFFER.terms}</p>
            </div>

            {/* Price + action */}
            <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <div className="rounded-xl border border-white/15 bg-white/5 px-4 py-4 sm:px-5 sm:py-5">
                <p className="text-xs font-medium text-on-inverse-muted">Founding price, per month</p>
                <ul className="mt-3 divide-y divide-white/10">
                  {plans.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold sm:text-base">{p.name}</p>
                        <p className="text-xs text-on-inverse-muted">{p.minutes} included</p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="font-display text-xl font-semibold leading-none tabular-nums sm:text-2xl">
                          ${p.founding}
                          <span className="text-xs font-medium text-on-inverse-muted sm:text-sm">/mo</span>
                        </p>
                        <p className="mt-1 text-[11px] text-on-inverse-muted sm:text-xs">
                          <span className="sr-only">Regular price </span>
                          <s>${p.regular}</s> · save {p.savingPercent}%
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <ButtonLink
                to="/signup"
                variant="cta"
                size="lg"
                className="w-full"
                onClick={() => trackHomeCta('founding_primary', { offer: 'founding_price' })}
              >
                Claim a founding spot
                <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
              </ButtonLink>
              <p className="text-center text-xs text-on-inverse-muted sm:text-sm">{TRIAL.short}</p>
              <Link
                to="/demo"
                className="focus-ring -mt-1 inline-flex min-h-[44px] items-center justify-center text-sm font-semibold underline underline-offset-4"
              >
                Prefer a walkthrough? Book a demo
              </Link>
            </div>

            {/* Perks */}
            <div className="min-w-0 lg:col-start-1 lg:row-start-2">
              {/* Phones: short titles, explanations one tap away. */}
              <div className="sm:hidden">
                <ul className="grid grid-cols-2 gap-2">
                  {perks.map((perk, i) => {
                    const Icon = PERK_ICONS[i] ?? Check;
                    return (
                      <li key={perk.title} className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[13px] font-semibold leading-snug">
                        <Icon aria-hidden="true" size={14} className="shrink-0" />
                        {perk.title}
                      </li>
                    );
                  })}
                </ul>
                <details className="group mt-1">
                  <summary className="focus-ring flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded-lg text-sm font-semibold [&::-webkit-details-marker]:hidden">
                    How each one works
                    <ChevronDown aria-hidden="true" size={16} className="transition-transform duration-base group-open:rotate-180 motion-reduce:transition-none" />
                  </summary>
                  <dl className="space-y-3 pb-1 pt-1">
                    {perks.map((perk) => (
                      <div key={perk.title}>
                        <dt className="text-sm font-semibold">{perk.title}</dt>
                        <dd className="mt-0.5 text-sm leading-relaxed text-on-inverse-muted">{perk.body}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </div>

              {/* Tablet and up: full explanations. */}
              <ul className="hidden gap-x-6 gap-y-5 sm:grid sm:grid-cols-2">
                {perks.map((perk, i) => {
                  const Icon = PERK_ICONS[i] ?? Check;
                  return (
                    <li key={perk.title} className="flex gap-3">
                      <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10">
                        <Icon size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{perk.title}</p>
                        <p className="mt-0.5 text-sm leading-relaxed text-on-inverse-muted">{perk.body}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <p className="mt-6 border-t border-white/10 pt-4 text-[11px] leading-snug text-on-inverse-muted sm:text-xs sm:leading-relaxed">{FOUNDING_OFFER.fineprint}</p>
        </div>
      </div>
    </section>
  );
}

function EarlyFallback() {
  return (
    <section id="founding" aria-labelledby="founding-heading" className="border-t border-border py-10 sm:py-14 lg:py-16">
      <div className={container}>
        <div className={`grid gap-5 rounded-2xl p-5 sm:p-8 md:grid-cols-[1.2fr_0.8fr] md:items-center ${BLOCKS.blurple.box}`}>
          <div>
            <p className="text-xs font-semibold">Founding customers</p>
            <h2 id="founding-heading" className="mt-2 font-display text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
              We’re early, and we’ll say so
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed sm:text-base">
              Vireek is a young product. We don’t publish customer counts, logos or quotes we can’t back up. Start the trial, listen to real
              calls on your own line, and judge Sarah on that.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <ButtonLink to="/signup" variant="secondary" size="lg" className="w-full" onClick={() => trackHomeCta('founding_primary')}>
              Start free trial
              <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
            </ButtonLink>
            <p className="text-center text-xs sm:text-sm">{TRIAL.short}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
