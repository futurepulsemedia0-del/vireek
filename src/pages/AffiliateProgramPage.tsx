import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Gift, Repeat } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { formatCurrency } from '@/lib/format';
import { AFFILIATE_MAX_COMMISSION_PCT, AFFILIATE_MAX_MONTHS } from '@/lib/affiliateCommission';
import { estimateAffiliateEarnings } from '@/lib/affiliateEstimate';
import { PARTNER_REF_MAX_AGE_MS } from '@/lib/partnerPortal';
import { useSEO } from '@/lib/seo';

const APPLY_PATH = '/partner-portal/apply';
const REF_DAYS = Math.round(PARTNER_REF_MAX_AGE_MS / 86_400_000);
const usd = (cents: number) => formatCurrency(cents / 100, 'USD', { maximumFractionDigits: 0, minimumFractionDigits: 0 }, 'en-US');

const wrap = 'mx-auto w-full max-w-6xl px-6';
const h2 = 'text-balance text-3xl font-extrabold tracking-tight sm:text-4xl';

const BENEFITS = [
  { icon: Repeat, title: 'Recurring commission', body: 'Earn on your referral’s subscription for the term confirmed when you are approved.' },
  { icon: Clock, title: `${REF_DAYS}-day attribution`, body: `If they sign up within ${REF_DAYS} days in the same browser, the referral is still yours.` },
  { icon: Gift, title: 'Free to join', body: 'No fee, no purchase and no minimum audience size.' },
];

const STEPS = [
  ['Apply.', 'Sign in or create an account, then tell us where you will share Vireek.'],
  ['Get approved.', 'Our team reviews your application and confirms your terms.'],
  ['Share your link.', 'Use it in a video, a newsletter, a trade group or a text message.'],
  ['Get paid.', 'Commission is confirmed after your referral becomes a paying customer.'],
];

const FAQ = [
  ['How much is the commission?', 'Your rate and term are confirmed when you are approved.'],
  ['What counts as a valid referral?', 'A business that signs up through your tracked link and becomes a paying Vireek customer.'],
  ['Why do I need an account to apply?', 'Your referral link, referrals and commissions live in your partner portal.'],
  ['I run an agency or want to resell. Is this for me?', 'The Partners program covers agencies, resellers and larger relationships.'],
];

function ApplyLink() {
  return (
    <Link to={APPLY_PATH} className="focus-ring inline-flex min-h-11 items-center rounded-full bg-accent px-7 text-sm font-bold text-on-accent">
      Apply now
    </Link>
  );
}

function Range(props: { label: string; value: number; shown: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <label className="block text-sm font-semibold">
      <span className="flex justify-between gap-4">
        <span>{props.label}</span>
        <span aria-hidden="true">{props.shown}</span>
      </span>
      <input
        type="range"
        className="focus-ring mt-1 h-11 w-full accent-current"
        aria-label={props.label}
        aria-valuetext={props.shown}
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Estimator() {
  const [referrals, setReferrals] = useState(10);
  const [planUsd, setPlan] = useState(200);
  const [ratePct, setRate] = useState(15);
  const [term, setTerm] = useState(AFFILIATE_MAX_MONTHS);
  const { monthlyCents, totalCents, months } = estimateAffiliateEarnings({ referrals, planUsd, ratePct, months: term });

  return (
    <section aria-labelledby="estimate" className="bg-bg-secondary py-20">
      <div className={`${wrap} grid items-center gap-12 lg:grid-cols-2`}>
        <div>
          <h2 id="estimate" className={h2}>Estimate your earnings.</h2>
          <p className="mb-8 mt-3 text-text-secondary">An illustration, not an offer. It assumes every referral stays for the full term.</p>
          <div className="space-y-3">
            <Range label="Paying customers you refer" value={referrals} shown={String(referrals)} min={1} max={50} onChange={setReferrals} />
            <Range label="Their monthly plan (example)" value={planUsd} shown={usd(planUsd * 100)} min={50} max={1800} step={50} onChange={setPlan} />
            <Range label="Commission rate (example)" value={ratePct} shown={`${ratePct}%`} min={5} max={AFFILIATE_MAX_COMMISSION_PCT} onChange={setRate} />
            <Range label="Commission term in months" value={term} shown={String(term)} min={1} max={AFFILIATE_MAX_MONTHS} onChange={setTerm} />
          </div>
        </div>
        <div className="rounded-surface border border-border bg-bg-primary p-8" role="status">
          <p className="text-text-secondary">Total over the term</p>
          <p className="text-6xl font-extrabold tabular-nums sm:text-7xl" data-testid="estimate-total">{usd(totalCents)}</p>
          <p className="mt-2 text-text-secondary">{usd(monthlyCents)} per month</p>
          <div className="mt-8 flex h-32 items-end gap-1.5" aria-hidden="true">
            {Array.from({ length: AFFILIATE_MAX_MONTHS }, (_, i) => (
              <span key={i} className="flex-1 bg-accent" style={{ height: i < months ? `${((i + 1) / months) * 100}%` : 0 }} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function AffiliateProgramPage() {
  useSEO({
    title: 'Affiliate Program — Refer Vireek, Earn Commission',
    description: 'Join the Vireek affiliate program: get a tracked referral link and earn recurring commission on businesses that become paying customers.',
    canonical: 'https://vireek.com/affiliate',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-16 text-text-primary">
        <section className="grid bg-surface-inverse text-on-inverse lg:grid-cols-2">
          <div className="self-center px-6 py-16 lg:px-12">
            <h1 className="text-balance text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Become a Vireek affiliate.</h1>
            <p className="mb-8 mt-5 max-w-md text-lg">Get a commission for bringing home service businesses to Vireek, the AI receptionist that answers their calls.</p>
            <Link to={APPLY_PATH} className="focus-ring inline-flex min-h-11 items-center rounded-full bg-bg-primary px-7 text-sm font-bold text-text-primary">
              Apply now
            </Link>
          </div>
          <img src="/images/home-stack/emergency.webp" alt="An HVAC technician inspecting an outdoor AC unit" width={1600} height={900} loading="eager" fetchPriority="high" decoding="async" className="aspect-[4/3] h-full w-full object-cover lg:aspect-auto lg:min-h-96" />
        </section>

        <section aria-labelledby="refer" className={`${wrap} py-20 text-center`}>
          <h2 id="refer" className={h2}>Refer and earn.</h2>
          <ul className="mt-12 grid gap-10 text-start md:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, body }) => (
              <li key={title}>
                <Icon aria-hidden="true" className="h-12 w-12" strokeWidth={1.5} />
                <h3 className="mt-5 text-xl font-bold">{title}</h3>
                <p className="mt-2 text-text-secondary">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${wrap} grid items-center gap-10 pb-20 md:grid-cols-2`}>
          <div>
            <h2 className={h2}>Recommend it to people you already know.</h2>
            <p className="mt-4 text-text-secondary">HVAC, plumbing, electrical and cleaning businesses lose work when nobody picks up. Vireek answers, books the job and flags emergencies.</p>
          </div>
          <img src="/images/home-stack/answering.webp" alt="A mechanic on the phone in a workshop" width={1600} height={900} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
          <img src="/images/home-stack/follow-up.webp" alt="A person holding a phone on a sofa" width={1600} height={900} loading="lazy" decoding="async" className="order-last aspect-[4/3] w-full object-cover md:order-none" />
          <div>
            <h2 className={h2}>Share it your way.</h2>
            <p className="mt-4 text-text-secondary">A video description, a newsletter, a trade group or a text message. One link, credited to you.</p>
          </div>
        </section>

        <section aria-labelledby="start" className="bg-surface-inverse py-20 text-on-inverse">
          <div className="mx-auto max-w-2xl px-6 text-center">
            <h2 id="start" className={h2}>How to get started.</h2>
            <ol className="my-10 text-start">
              {STEPS.map(([title, body], i) => (
                <li key={title} className="flex gap-6 border-b border-border py-6">
                  <span aria-hidden="true" className="text-3xl font-extrabold">{i + 1}</span>
                  <div>
                    <h3 className="text-xl font-bold">{title}</h3>
                    <p className="mt-1">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Link to={APPLY_PATH} className="focus-ring inline-flex min-h-11 items-center rounded-full bg-bg-primary px-7 text-sm font-bold text-text-primary">
              Apply now
            </Link>
          </div>
        </section>

        <Estimator />

        <section aria-labelledby="faq" className="mx-auto max-w-3xl px-6 py-20">
          <h2 id="faq" className={`${h2} mb-8 text-center`}>Frequently asked questions.</h2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="border-b border-border">
              <summary className="focus-ring cursor-pointer py-5 font-bold">{q}</summary>
              <p className="pb-5 text-text-secondary">{a}</p>
            </details>
          ))}
          <p className="mt-6 text-center">
            <Link to="/partners" className="focus-ring font-semibold underline">See the Partners program</Link>
          </p>
          <div className="mt-10 text-center"><ApplyLink /></div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
