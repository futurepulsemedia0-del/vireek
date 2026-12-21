import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { Button } from '@/components/ui/Button';
import { IndustryRoiCalculator } from '@/components/sections/IndustryRoiCalculator';
import { CALL_EXAMPLES } from '@/lib/callExamples';
import { INDUSTRIES, getIndustryBySlug } from '@/lib/industries';
import { CITIES, buildLocalJsonLd, buildLocalPage, getCityBySlug, locationPath } from '@/lib/locations';
import { useSEO } from '@/lib/seo';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const H2 = 'font-display text-3xl tracking-tight text-text-primary md:text-4xl';
const WRAP = 'mx-auto max-w-5xl px-6 py-16';

/** "May through September" or a wrapping "November through March" into 12 flags. */
function peakMonths(season: string): boolean[] {
  const [start, end] = season.split(' through ').map((m) => MONTHS.indexOf(m));
  return MONTHS.map((_, i) => (start <= end ? i >= start && i <= end : i >= start || i <= end));
}

const pill = (on: boolean) =>
  `focus-ring min-h-11 rounded-full border px-4 text-sm font-semibold ${on ? 'border-accent bg-accent text-on-accent' : 'border-border text-text-primary'}`;

function CallDemo({ slug }: { slug: string }) {
  const examples = CALL_EXAMPLES[slug];
  const [index, setIndex] = useState(0);
  if (!examples) return null;
  const [, caller, ask] = examples[index];
  return (
    <div className="rounded-2xl border border-border bg-bg-secondary p-6">
      <h2 className="font-display text-2xl text-text-primary">How a call starts</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {examples.map(([label], i) => (
          <button key={label} type="button" aria-pressed={i === index} onClick={() => setIndex(i)} className={pill(i === index)}>
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="mt-5 flex min-h-56 flex-col gap-3 text-text-primary">
        <p className="mr-8 rounded-2xl bg-bg-tertiary p-4">
          <span className="sr-only">Caller: </span>{caller}
        </p>
        <p className="ml-8 rounded-2xl bg-accent p-4 text-on-accent">
          <span className="sr-only">Sarah: </span>{ask}
        </p>
        <p className="border-t border-border pt-3 font-semibold">
          {index === 0 ? 'Urgent calls are flagged for your team.' : 'Job details are captured for booking.'}
        </p>
      </div>
      <p className="mt-2 text-xs text-text-secondary">Example conversation for illustration.</p>
    </div>
  );
}

export function LocationTradePage() {
  const { city: citySlug, trade } = useParams<{ city: string; trade: string }>();
  const city = getCityBySlug(citySlug);
  const industry = getIndustryBySlug(trade);
  const page = useMemo(() => (city && industry ? buildLocalPage(industry, city) : null), [city, industry]);
  const jsonLd = useMemo(
    () => (city && industry && page ? buildLocalJsonLd(industry, city, page) : []),
    [city, industry, page],
  );
  const [areaIndex, setAreaIndex] = useState(0);

  useSEO({
    title: page?.title ?? 'Service Areas | Vireek',
    description: page?.description ?? 'Vireek answers every call for home service companies across the US.',
    canonical: page?.canonical ?? 'https://vireek.com/locations',
    jsonLd,
  });

  if (!city || !industry || !page) return <Navigate to="/locations" replace />;

  const { name, capabilities } = industry;
  const peak = peakMonths(city.peakSeason);
  const area = city.suburbs[areaIndex] ?? city.suburbs[0];
  const conditions = [
    ...page.drivers.map((d) => ({ title: d.label, text: d.text })),
    { title: 'Local homes', text: city.housingNote },
  ];

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <section className={WRAP}>
          <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-text-secondary">
            <Link to="/locations" className="focus-ring underline">Locations</Link>
            <span aria-hidden="true">/</span>
            <Link to={locationPath(city)} className="focus-ring underline">{city.name}</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{name}</span>
          </nav>
          <div className="mt-10 grid items-start gap-12 lg:grid-cols-2">
            <div>
              <h1 className="text-balance font-display text-4xl tracking-tight text-text-primary md:text-6xl">{page.h1}</h1>
              <p className="mt-6 text-lg leading-8 text-text-secondary">{page.intro}</p>
              <div className="mt-8 flex flex-wrap items-center gap-5">
                <Link to="/login"><Button variant="primary" size="lg">Start Free Trial</Button></Link>
                <Link to="/pricing" className="focus-ring text-accent underline">View pricing</Link>
              </div>
            </div>
            <CallDemo key={industry.slug} slug={industry.slug} />
          </div>
        </section>

        <section className={WRAP}>
          <h2 className={H2}>Peak season runs {city.peakSeason}</h2>
          <p className="mt-4 text-lg text-text-secondary">{city.seasonNote}</p>
          <div role="img" aria-label={`Peak season: ${city.peakSeason}`} className="mt-8 grid grid-cols-12 gap-1">
            {MONTHS.map((m, i) => (
              <div key={m} aria-hidden="true" className="flex h-28 flex-col justify-end gap-2 text-center text-xs text-text-secondary">
                <div className={peak[i] ? 'h-20 bg-accent' : 'h-5 bg-bg-tertiary'} />
                {m.slice(0, 3)}
              </div>
            ))}
          </div>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {conditions.map((c) => (
              <div key={c.title} className="border-t-2 border-text-primary pt-4">
                <h3 className="font-display text-xl text-text-primary">{c.title}</h3>
                <p className="mt-2 leading-7 text-text-secondary">{c.text}</p>
              </div>
            ))}
          </div>
        </section>

        <IndustryRoiCalculator key={`${city.slug}-${industry.slug}`} industry={industry} />

        <section className={`${WRAP} grid gap-12 md:grid-cols-2`}>
          <div>
            <h2 className={H2}>How Vireek helps</h2>
            <ul className="mt-6">
              {capabilities.map((cap) => (
                <li key={cap} className="border-t border-border py-4 text-text-primary">{cap}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className={H2}>Around {city.name}</h2>
            <div className="mt-6 flex flex-wrap gap-2">
              {city.suburbs.map((s, i) => (
                <button key={s} type="button" aria-pressed={s === area} onClick={() => setAreaIndex(i)} className={pill(s === area)}>
                  {s}
                </button>
              ))}
            </div>
            <p aria-live="polite" className="mt-6 text-lg text-text-secondary">
              Calling from {area}? Sarah collects the location and job details, so your team knows where to go.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-6 py-16">
          <h2 className={H2}>{name} in {city.name}: common questions</h2>
          <div className="mt-6">
            {page.faq.map((item) => (
              <details key={item.q} className="border-b border-border">
                <summary className="focus-ring cursor-pointer py-5 text-lg text-text-primary">{item.q}</summary>
                <p className="pb-5 leading-7 text-text-secondary">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={`${WRAP} grid gap-10 md:grid-cols-2`}>
          <nav aria-label={`Other trades in ${city.name}`}>
            <h2 className="font-display text-2xl text-text-primary">Other trades in {city.name}</h2>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
              {INDUSTRIES.filter((i) => i.slug !== industry.slug).map((other) => (
                <Link key={other.slug} to={locationPath(city, other)} className="focus-ring py-2 text-accent underline">{other.name}</Link>
              ))}
            </div>
          </nav>
          <nav aria-label={`${name} in other cities`}>
            <h2 className="font-display text-2xl text-text-primary">{name} in other cities</h2>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
              {CITIES.filter((c) => c.slug !== city.slug).map((other) => (
                <Link key={other.slug} to={locationPath(other, industry)} className="focus-ring py-2 text-accent underline">{other.name}</Link>
              ))}
            </div>
          </nav>
        </section>

        <section className="px-6 py-20 text-center">
          <h2 className={H2}>Stop losing {city.name} leads to voicemail.</h2>
          <p className="mx-auto mt-4 max-w-xl text-text-secondary">Set up Vireek in minutes and start answering every call today.</p>
          <Link to="/login" className="mt-8 inline-block"><Button variant="primary" size="lg">Start Free Trial</Button></Link>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
