import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { CookieConsent } from '@/components/CookieConsent';
import { EarlyAccessForm } from '@/components/report-page/EarlyAccessForm';
import { WeekCoverage } from '@/components/report-page/WeekCoverage';
import { useSEO } from '@/lib/seo';

// Publish no statistic here without a source, sample size and date range.
const EMAIL = 'ali@vireek.com';

const METHOD = [
  ['Source', 'Calls handled on Vireek and, where partners opt in, other home-service phone systems.'],
  ['Period', 'A full 12 months, so summer HVAC spikes and other seasons are represented fairly.'],
  ['Privacy', 'Aggregated and anonymized. No business or customer is identifiable.'],
  ['Disclosure', 'Sample size, sources and every calculation published beside the findings.'],
] as const;

const TOPICS = [
  ['Unanswered calls', 'What share goes unanswered, and at which hours'],
  ['Response speed', 'How quickly answering affects whether a caller books'],
  ['Urgency', 'Which calls are emergencies and which are routine'],
  ['After hours', 'Evening and weekend volume against business hours'],
  ['Region and season', 'Patterns across HVAC, plumbing, electrical and roofing'],
] as const;

const WRAP = 'mx-auto max-w-6xl px-6 sm:px-8';
const LINK = 'focus-ring mt-6 inline-flex min-h-touch items-center font-semibold text-text-primary underline underline-offset-4';

export function ReportPage() {
  useSEO({
    title: 'The State of Home Service Calls Report | Vireek',
    description:
      'An annual, independently-methodologied report on how home-service businesses handle inbound calls — response times, missed-call rates, and booking outcomes. Get notified when the first edition publishes.',
    canonical: 'https://vireek.com/report',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pb-28 pt-28">
        <header className={WRAP}>
          <BackButton />
          <h1 className="mt-12 text-balance text-display-2xl text-text-primary sm:text-7xl lg:text-8xl">
            The State of Home Service Calls
          </h1>
          <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
            <p className="max-w-2xl text-xl leading-8 text-text-secondary sm:text-2xl sm:leading-9">
              An annual study of what happens when a customer phones a home-service business: who answers,
              how fast, and whether it becomes a job.
            </p>
            <p className="text-text-muted">Vireek Research. First edition in progress.</p>
          </div>
          <Button type="button" size="lg" className="mt-8" onClick={() => document.getElementById('signup')?.scrollIntoView()}>
            Get the first edition
          </Button>
        </header>

        <section className={`${WRAP} mt-24`}>
          <WeekCoverage />
        </section>

        <section id="signup" className={`${WRAP} mt-32 scroll-mt-24`}>
          <div className="grid gap-10 rounded-surface bg-bg-secondary p-7 sm:p-14 lg:grid-cols-[2fr_3fr]">
            <div>
              <h2 className="text-display-lg text-text-primary">Read it the day it publishes</h2>
              <p className="mt-5 text-lg text-text-secondary">One email with the first edition.</p>
            </div>
            <EarlyAccessForm />
          </div>
        </section>

        <section className={`${WRAP} mt-32`}>
          <h2 className="max-w-3xl text-balance text-display-xl text-text-primary">
            Most decisions about phone coverage rest on gut feel. This one should be citable.
          </h2>
          <dl className="mt-16 grid gap-x-10 gap-y-12 md:grid-cols-2">
            {METHOD.map(([term, detail]) => (
              <div key={term} className="border-t-2 border-text-primary pt-5">
                <dt className="text-lg font-semibold text-text-primary">{term}</dt>
                <dd className="mt-2 text-lg leading-8 text-text-secondary">{detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={`${WRAP} mt-32`}>
          <h2 className="mb-10 text-display-lg text-text-primary">In the first edition</h2>
          <ul>
            {TOPICS.map(([title, detail]) => (
              <li key={title} className="grid items-baseline gap-2 border-t border-border py-7 md:grid-cols-[2fr_3fr_auto] md:gap-8">
                <h3 className="text-2xl font-medium text-text-primary">{title}</h3>
                <p className="text-lg text-text-secondary">{detail}</p>
                <span className="text-sm text-text-muted">Findings pending</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${WRAP} mt-24 grid gap-12 md:grid-cols-2`}>
          <div className="border-t-2 border-text-primary pt-8">
            <h2 className="text-display-lg text-text-primary">Contribute your data</h2>
            <p className="mt-5 text-lg text-text-secondary">
              One company’s calls reflect one company. Many businesses together reflect the industry.
            </p>
            <a className={LINK} href={`mailto:${EMAIL}?subject=Data%20Partner%20-%20State%20of%20Home%20Service%20Calls`}>
              Become a data partner
            </a>
          </div>
          <div className="border-t-2 border-text-primary pt-8">
            <h2 className="text-display-lg text-text-primary">Press and research</h2>
            <p className="mt-5 text-lg text-text-secondary">
              Ask for early findings, a cut for your region or trade, or an on-the-record conversation.
            </p>
            <a className={LINK} href={`mailto:${EMAIL}`}>Contact us</a>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
