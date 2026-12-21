import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/ui/BackButton';
import { CookieConsent } from '@/components/CookieConsent';
import { useSEO } from '@/lib/seo';
import { DeepContent } from '@/components/marketing/DeepContent';
import { ABOUT_DEEP } from '@/lib/deepContent/about';

const OUR_VALUES = [
  {
    title: 'Radical Transparency',
    body: 'No fake testimonials, invented customer counts, or hidden pricing claims. What you see is what you get.',
  },
  {
    title: 'Built for One Industry, Done Right',
    body: 'Vireek focuses on home-service businesses rather than trying to be a generic receptionist for everyone.',
  },
  {
    title: 'Always Improving',
    body: 'Vireek is continuously being improved through hands-on product development and direct attention to the customer experience.',
  },
  {
    title: 'Follow Through',
    body: 'The product should not simply answer calls; it should help businesses capture information and move conversations toward the next step.',
  },
];

const WHY_VIREEK = [
  {
    title: 'Built for Trades, Not Generic Business',
    body: 'Sarah understands HVAC, plumbing, roofing, electrical, and restoration workflows — not just a generic intake script. She asks the right questions for your trade.',
  },
  {
    title: 'Honest, Transparent Pricing',
    body: 'No hidden fees, no long contracts, no surprise overages. You see your plan, your included minutes, and your per-minute rate up front.',
  },
  {
    title: 'We Follow Through, Not Just Answer',
    body: 'Sarah does not just take a message and hang up. She captures lead details, books appointments, flags emergencies, and routes the call to the right next step.',
  },
];

const HORIZONS = [
  { title: 'Today', body: 'Sarah answers calls 24/7, captures lead details, books appointments and flags emergencies.' },
  { title: 'Near-term focus', body: 'Deeper integrations with field-service software and stronger automated follow-up, so a captured lead reaches its next step without manual data entry.' },
  { title: 'Exploring, not available yet', body: 'Smarter call summaries, trend detection across call volume and workflows that reduce busywork.' },
];

/** Editorial row: heading in a narrow left column, content in the reading column. */
function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="px-6">
      <div className="mx-auto grid max-w-5xl gap-8 border-t border-border py-16 md:grid-cols-3 md:py-24">
        <h2 id={id} className="font-display text-2xl tracking-tight text-text-primary md:text-3xl">{title}</h2>
        <div className="md:col-span-2">{children}</div>
      </div>
    </section>
  );
}

function Statements({ items }: { items: { title: string; body: string }[] }) {
  return (
    <dl>
      {items.map((item) => (
        <div key={item.title} className="border-b border-border py-7 first:pt-0 last:border-b-0 last:pb-0">
          <dt className="font-display text-2xl text-text-primary">{item.title}</dt>
          <dd className="mt-3 text-lg leading-8 text-text-secondary">{item.body}</dd>
        </div>
      ))}
    </dl>
  );
}

function SEO() {
  useSEO({
    title: 'About Vireek — Built for Home Service Contractors',
    description: 'Learn why Vireek was built specifically for home service businesses and how Sarah helps contractors handle more calls without adding a traditional receptionist.',
    canonical: 'https://vireek.com/about',
  });
  return null;
}

export function AboutPage() {
  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <section className="px-6 pb-20 pt-10 md:pb-28">
          <div className="mx-auto max-w-5xl">
            <BackButton />
            <h1 className="mt-14 max-w-4xl text-balance font-display text-5xl leading-tight tracking-tight text-text-primary md:text-7xl">
              We built Sarah because contractors deserve better.
            </h1>
            <p className="mt-10 max-w-2xl text-xl leading-9 text-text-secondary md:ml-auto">
              Vireek is an AI voice receptionist built for home-service businesses. Sarah answers every call, 24/7,
              captures lead details, books appointments, and flags emergencies, so you never lose a job to voicemail again.
            </p>
          </div>
        </section>

        <Section id="story" title="Why we started Vireek">
          <div className="space-y-6 font-display text-xl leading-9 text-text-primary">
          <p>I have spent enough time around home-service businesses to know how the phone actually rings. It rings while you are under a sink, on a roof, or halfway through an install. It rings after hours, on weekends, and during the rush when three jobs are backing up at once. And far too often, it goes unanswered.</p>
          <p>A missed call is not just a missed call. It is a homeowner with a flooded basement calling the next plumber on the list. It is a lead who already decided to buy and just needed someone to pick up. Every unanswered ring is a job that went to a competitor — not because they were better, but because they answered first.</p>
          <p>The options contractors have today are not great. A full-time receptionist is expensive and still takes breaks, gets sick, and goes home at 5. Generic answering services can take a message, but they do not know the difference between a tripped breaker and a tripped GFCI, and they definitely cannot qualify a lead or book a job. Voicemail just sits there.</p>
          <p>I wanted something better — something built specifically for the trades. So I built Vireek. Sarah is designed around the realities of HVAC, plumbing, roofing, electrical, and restoration businesses. She knows what an emergency sounds like, she asks the questions that matter for your trade, and she does it 24/7 without hiring, training, or turnover.</p>
          <p>Vireek is early. We are not claiming to have thousands of customers or a massive team. What we do have is a product that solves a real problem for contractors, and a commitment to build it honestly alongside the businesses that use it. If you are a contractor who is tired of losing jobs to voicemail, I would love for you to try it.</p>
          </div>
          <Link to="/leadership" className="focus-ring mt-8 inline-block py-2 text-accent underline">
            Meet the team &amp; advisors
          </Link>
        </Section>

        <Section id="different" title="What makes us different">
          <Statements items={WHY_VIREEK} />
        </Section>

        <Section id="values" title="What we believe in">
          <Statements items={OUR_VALUES} />
        </Section>

        <Section id="next" title="Where we’re headed">
          <p className="text-lg leading-8 text-text-secondary">
            Vireek is early, and we are building with intent. The{' '}
            <Link to="/roadmap" className="focus-ring text-accent underline">roadmap</Link> is shaped by the contractors
            who use the product and the realities of running a home-service business.
          </p>
          <ol className="mt-10 grid gap-6 sm:grid-cols-3">
            {HORIZONS.map((h, i) => (
              <li key={h.title} className={`border-t-4 pt-4 ${i === 0 ? 'border-accent' : 'border-border'}`}>
                <h3 className="font-display text-lg text-text-primary">{h.title}</h3>
                <p className="mt-2 leading-7 text-text-secondary">{h.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 leading-7 text-text-secondary">
            We would rather build carefully with feedback from real contractors than ship something half-finished.
          </p>
        </Section>

        <DeepContent data={ABOUT_DEEP} idPrefix="about" />

        <section className="px-6">
          <div className="mx-auto max-w-5xl border-t border-border py-20 text-center md:py-28">
            <h2 className="font-display text-4xl tracking-tight text-text-primary md:text-5xl">Ready to stop missing calls?</h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-text-secondary">Start free and hear how Sarah handles your calls.</p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
              <Link to="/login"><Button variant="primary" size="lg">Start Free Trial</Button></Link>
              <Link to="/pricing" className="focus-ring text-accent underline">View pricing</Link>
            </div>
            <p className="mt-4 text-sm text-text-secondary">Cancel anytime. No contracts.</p>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
