import { useState } from 'react';
import {
  PhoneCall,
  Brain,
  PhoneForwarded,
  UserPlus,
  CalendarClock,
  MessageSquareText,
  MessageCircle,
  Database,
  BarChart3,
  Boxes,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/ui/BackButton';
import { CookieConsent } from '@/components/CookieConsent';
import { useSEO } from '@/lib/seo';
import { DeepContent } from '@/components/marketing/DeepContent';
import { FEATURES_DEEP } from '@/lib/deepContent/features';
import { CallFlow } from '@/components/features/CallFlow';

type Feature = {
  icon: LucideIcon;
  title: string;
  body: string;
  href?: string;
};

type Category = {
  icon: LucideIcon;
  label: string;
  tagline: string;
  features: Feature[];
};

const CATEGORIES: Category[] = [
  {
    icon: PhoneCall,
    label: 'Call Intelligence',
    tagline: 'Every call answered, understood, and scored.',
    features: [
      { icon: PhoneCall, title: '24/7 AI Answering', body: 'Sarah picks up every call, day or night, so no lead ever hits voicemail.' },
      { icon: Brain, title: 'Call Summaries', body: 'A clean recap of every conversation lands in your inbox and CRM automatically.' },
      { icon: Brain, title: 'Intent Detection', body: 'Sarah detects what the caller needs and routes the conversation accordingly.' },
      { icon: PhoneForwarded, title: 'Live Escalation', body: 'Sarah brings a real team member into a call — warm transfer with full context, or live barge-in.', href: '/features/live-escalation' },
    ],
  },
  {
    icon: UserPlus,
    label: 'Lead Management',
    tagline: 'From first call to qualified lead — automatically.',
    features: [
      { icon: UserPlus, title: 'Customer Capture', body: 'Every caller\u2019s name, number, and issue is logged the moment they reach out.' },
      { icon: UserPlus, title: 'Lead Qualification', body: 'Sarah asks trade-relevant questions to separate routine service from urgent issues.', href: '/features/lead-qualification' },
      { icon: UserPlus, title: 'Deduplication', body: 'Repeat callers are recognized and their profile enriched — no manual data entry.' },
    ],
  },
  {
    icon: CalendarClock,
    label: 'Scheduling',
    tagline: 'From "hello" to a confirmed slot on the calendar.',
    features: [
      { icon: CalendarClock, title: 'Smart Booking', body: 'Sarah checks your calendar and books the appointment before the caller hangs up.' },
      { icon: CalendarClock, title: 'Google Calendar Sync', body: 'Booked slots sync live to your Google Calendar with no double-booking.' },
      { icon: CalendarClock, title: 'Reschedule Handling', body: 'Customer texts "reschedule," Sarah offers new slots, and the booking updates itself.' },
    ],
  },
  {
    icon: MessageSquareText,
    label: 'Customer Communication',
    tagline: 'Every interaction confirmed and followed up.',
    features: [
      { icon: MessageSquareText, title: 'SMS Confirmations', body: 'Customers get an instant text confirming the time, address, and details.' },
      { icon: MessageSquareText, title: 'Appointment Reminders', body: '24-hour and 1-hour heads-up texts reduce no-shows automatically.' },
      { icon: MessageSquareText, title: 'Missed-Call Text-Back', body: 'A missed call gets an instant "sorry we missed you" text with a booking link.', href: '/features/sms-text-back' },
      { icon: MessageCircle, title: 'WhatsApp & Instagram DMs', body: 'Sarah answers WhatsApp messages and Instagram DMs instantly, qualifies the lead, and books the job.', href: '/features/whatsapp-instagram-dm' },
    ],
  },
  {
    icon: Database,
    label: 'CRM',
    tagline: 'Your customer data, synced everywhere.',
    features: [
      { icon: Database, title: 'CRM Sync', body: 'Call details, lead info, and bookings sync to ServiceTitan, Housecall Pro, and Jobber.' },
      { icon: Database, title: 'Knowledge Base Sync', body: 'Any update to your business info is pushed straight into Sarah\u2019s live prompt.' },
      { icon: Database, title: 'Unified Inbox', body: 'Facebook, Angi, Thumbtack, and Google chat all land in one thread.' },
    ],
  },
  {
    icon: BarChart3,
    label: 'Analytics',
    tagline: 'Know what happens on every call.',
    features: [
      { icon: BarChart3, title: 'Call Analytics', body: 'See call volume, outcomes, lead scores, and booking rates in real time.' },
      { icon: BarChart3, title: 'Sentiment Scoring', body: 'Every call is scored for sentiment, with alerts on negative interactions.' },
      { icon: BarChart3, title: 'Call QA', body: 'Daily random calls are graded on professionalism, empathy, and accuracy.' },
    ],
  },
  {
    icon: Boxes,
    label: 'Operations',
    tagline: 'What keeps the business running behind the scenes.',
    features: [
      { icon: Boxes, title: 'Multi-Location', body: 'Every new location gets its own workspace, technician roster, and isolated analytics.' },
      { icon: Boxes, title: 'Dynamic Dispatch', body: 'Matches the right technician by skill, truck stock, and live GPS.' },
      { icon: Boxes, title: 'Parts Intelligence', body: 'Checks truck inventory before dispatch and auto-orders missing parts.' },
    ],
  },
  {
    icon: Zap,
    label: 'Automation',
    tagline: 'Workflows that run themselves.',
    features: [
      { icon: Zap, title: 'Follow-Up Engine', body: 'Quotes that go quiet for 3 days get an automatic, friendly nudge by email and SMS.' },
      { icon: Zap, title: 'Review Generation', body: 'Two hours after job completion, a review link goes out automatically.' },
      { icon: Zap, title: 'Abandoned Call Recovery', body: 'A missed call gets a text 15 minutes later with an incentive to book today.' },
    ],
  },
];

const H2 = 'font-display text-3xl tracking-tight text-text-primary md:text-4xl';

/** The categories follow one call from first ring to follow-up, so they are shown as stages. */
function CallJourney() {
  const [active, setActive] = useState(0);
  const category = CATEGORIES[active];
  const next = (active + 1) % CATEGORIES.length;

  return (
    <section aria-labelledby="journey-title" className="px-6 py-16">
      <div className="mx-auto max-w-5xl">
        <h2 id="journey-title" className={H2}>Pick a stage of the call</h2>
        <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {CATEGORIES.map((cat, i) => (
            <button
              key={cat.label} type="button" aria-pressed={i === active} onClick={() => setActive(i)}
              className={`focus-ring min-h-20 border-t-4 pt-3 text-left text-sm font-semibold ${i <= active ? 'border-accent' : 'border-border'} ${i === active ? 'text-text-primary' : 'text-text-secondary'}`}
            >
              {cat.label}
            </button>
          ))}
        </div>
        <div aria-live="polite" className="mt-6 min-h-80">
          <p className="text-lg text-text-secondary">{category.tagline}</p>
          <ul className="mt-5 grid gap-4 md:grid-cols-2">
            {category.features.map((f) => (
              <li key={f.title} className="rounded-xl border border-border bg-bg-secondary p-6">
                <f.icon aria-hidden="true" className="h-5 w-5 text-accent" />
                <h3 className="mt-3 font-display text-xl text-text-primary">{f.title}</h3>
                <p className="mt-2 leading-7 text-text-secondary">{f.body}</p>
                {f.href && (
                  <Link to={f.href} className="focus-ring mt-3 inline-block py-2 text-accent underline">
                    Learn more<span className="sr-only"> about {f.title}</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
        <Button variant="secondary" size="lg" className="mt-6" onClick={() => setActive(next)}>
          {next ? `Next: ${CATEGORIES[next].label}` : 'Start over'}
        </Button>
      </div>
    </section>
  );
}

function FeatureSearch() {
  const [query, setQuery] = useState('');
  const all = CATEGORIES.flatMap((c) => c.features);
  const q = query.trim().toLowerCase();
  const found = all.filter((f) => `${f.title} ${f.body}`.toLowerCase().includes(q));

  return (
    <section aria-labelledby="search-title" className="px-6 py-16">
      <div className="mx-auto max-w-4xl">
        <h2 id="search-title" className={H2}>Every feature, searchable</h2>
        <label htmlFor="feature-search" className="mt-6 block text-text-secondary">What do you need help with?</label>
        <input
          id="feature-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Try “text”, “calendar” or “dispatch”"
          className="focus-ring mt-2 min-h-12 w-full rounded-lg border border-border bg-bg-secondary px-4 text-text-primary"
        />
        <p aria-live="polite" className="mt-3 text-sm text-text-secondary">
          {found.length ? `Showing ${found.length} of ${all.length}` : 'Nothing matches. Try a shorter word.'}
        </p>
        <ul className="mt-4">
          {found.map((f) => (
            <li key={f.title} className="grid gap-2 border-t border-border py-5 md:grid-cols-3 md:gap-6">
              <h3 className="font-display text-lg text-text-primary">
                {f.href ? <Link to={f.href} className="focus-ring text-accent underline">{f.title}</Link> : f.title}
              </h3>
              <p className="leading-7 text-text-secondary md:col-span-2">{f.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function FeaturesPage() {
  useSEO({
    title: 'Features — AI Call Intelligence, Booking, CRM & More | Vireek',
    description: 'Explore every Vireek feature: 24/7 AI answering, lead qualification, smart booking, SMS confirmations, CRM sync, call analytics, multi-location operations, and automated follow-up.',
    canonical: 'https://vireek.com/features',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <section className="px-6 py-14">
          <div className="mx-auto max-w-5xl">
            <BackButton />
            <h1 className="mt-10 max-w-3xl text-balance font-display text-5xl tracking-tight text-text-primary md:text-7xl">
              Follow one call, from first ring to paid job.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-text-secondary">
              Everything Sarah handles so you don’t have to, across eight capability areas.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-5">
              <Link to="/login"><Button variant="primary" size="lg">Start Free Trial</Button></Link>
              <Link to="/platform" className="focus-ring text-accent underline">Explore the platform</Link>
            </div>
          </div>
        </section>

        <CallFlow />
        <CallJourney />
        <FeatureSearch />
        <DeepContent data={FEATURES_DEEP} idPrefix="features" />

        <section className="px-6 py-20 text-center">
          <h2 className={H2}>Vireek doesn’t just answer your phone</h2>
          <p className="mx-auto mt-4 max-w-xl text-text-secondary">It turns every customer call into a handled business opportunity.</p>
          <Link to="/login" className="mt-8 inline-block"><Button variant="primary" size="lg">Start Free Trial</Button></Link>
          <p className="mt-4 text-sm text-text-secondary">Cancel anytime. No contracts.</p>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
