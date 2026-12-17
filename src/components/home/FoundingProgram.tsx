import { ArrowRight, Check, LifeBuoy, Lock, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { FOUNDING_OFFER, TRIAL, foundingPlans } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { container, sectionY, BLOCKS } from './sectionStyles';

const PERK_ICONS = [Lock, Sparkles, LifeBuoy, Check] as const;

/**
 * Founding-customer program. No testimonials, logos or customer metrics.
 * Renders the concrete offer from homeContent.FOUNDING_OFFER; if it is null, falls back to an honest
 * "early product" message (the previous behaviour).
 */
export function FoundingProgram() {
  if (!FOUNDING_OFFER) return <EarlyFallback />;

  const plans = foundingPlans();
  const perks = [...FOUNDING_OFFER.perks, { title: 'Zero risk', body: `${TRIAL.days}-day free trial first. No contract, cancel anytime.` }];

  return (
    <section id="founding" aria-labelledby="founding-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <div className={`relative isolate overflow-hidden rounded-3xl p-6 sm:p-10 lg:p-14 ${BLOCKS.ink.box}`}>
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 -z-10 h-80 w-80 rounded-full bg-cta opacity-30 blur-3xl" />

          <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                Founding customers · first {FOUNDING_OFFER.spots} businesses
              </p>
              <h2 id="founding-heading" className="mt-5 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                Be one of our first {FOUNDING_OFFER.spots}. Pay founding prices for as long as you stay.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-on-inverse-muted sm:text-lg">{FOUNDING_OFFER.terms}</p>

              <ul className="mt-8 grid gap-5 sm:grid-cols-2">
                {perks.map((perk, i) => {
                  const Icon = PERK_ICONS[i] ?? Check;
                  return (
                    <li key={perk.title} className="flex gap-3">
                      <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10">
                        <Icon size={16} />
                      </span>
                      <div>
                        <p className="text-sm font-semibold">{perk.title}</p>
                        <p className="mt-1 text-sm leading-relaxed text-on-inverse-muted">{perk.body}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-col gap-4">
              <div className="rounded-2xl border border-white/15 bg-white/5 p-5 sm:p-6">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-on-inverse-muted">Founding price · per month</p>
                <ul className="mt-4 divide-y divide-white/10">
                  {plans.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                      <div>
                        <p className="text-base font-semibold">{p.name}</p>
                        <p className="text-xs text-on-inverse-muted">{p.minutes} included</p>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-2xl font-semibold leading-none">
                          ${p.founding}
                          <span className="text-sm font-medium text-on-inverse-muted">/mo</span>
                        </p>
                        <p className="mt-1 text-xs text-on-inverse-muted">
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
              <p className="text-center text-sm text-on-inverse-muted">{TRIAL.short}</p>
              <Link
                to="/demo"
                className="focus-ring inline-flex min-h-[44px] items-center justify-center text-sm font-semibold underline underline-offset-4"
              >
                Prefer a walkthrough? Book a demo
              </Link>
            </div>
          </div>

          <p className="mt-8 border-t border-white/10 pt-5 text-xs leading-relaxed text-on-inverse-muted">{FOUNDING_OFFER.fineprint}</p>
        </div>
      </div>
    </section>
  );
}

function EarlyFallback() {
  return (
    <section id="founding" aria-labelledby="founding-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <div className={`grid gap-8 rounded-2xl p-6 sm:p-10 md:grid-cols-[1.2fr_0.8fr] md:items-center ${BLOCKS.blurple.box}`}>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em]">Founding customers</p>
            <h2 id="founding-heading" className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              We’re early, and we’ll say so
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-relaxed sm:text-lg">
              Vireek is a young product. We don’t publish customer counts, logos or quotes we can’t back up. Start the trial, listen to real
              calls on your own line, and judge Sarah on that.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <ButtonLink to="/signup" variant="secondary" size="lg" className="w-full" onClick={() => trackHomeCta('founding_primary')}>
              Start free trial
              <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
            </ButtonLink>
            <p className="text-sm">{TRIAL.short}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
