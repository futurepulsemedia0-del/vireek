import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { NewsletterSignup } from '@/components/blog/NewsletterSignup';
import { ThemeSegmentedControl } from '@/components/ThemeSegmentedControl';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { UPCOMING_WEBINARS, PAST_WEBINARS } from '@/pages/WebinarsPage';
import { fetchPublicEvents, formatEventWhen, isSafeHttpsUrl, type EventsResult } from '@/lib/events';
import { useSEO } from '@/lib/seo';

const linkClass = 'mt-8 inline-block underline underline-offset-4';

function Shell({ path, title, description, children, rtl }: {
  path: string; title: string; description: string; children?: ReactNode; rtl?: boolean;
}) {
  useSEO({ title: `${title} | Vireek`, description, canonical: `https://vireek.com${path}` });
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-6 pb-24 pt-32" dir={rtl ? 'rtl' : undefined} lang={rtl ? 'fa' : undefined}>
        <h1 className="text-3xl font-semibold">{title}</h1>
        <p className="mt-4">{description}</p>
        {children}
      </main>
      <Footer />
    </>
  );
}

export function NewsletterPage() {
  return (
    <Shell path="/newsletter" title="Vireek newsletter" description="Product news and practical ideas for home service businesses.">
      <div className="mt-8"><NewsletterSignup source="newsletter_page" /></div>
    </Shell>
  );
}

export function WebinarDetailPage() {
  const { slug } = useParams();
  const upcoming = UPCOMING_WEBINARS.find((w) => w.slug === slug);
  const past = PAST_WEBINARS.find((w) => w.slug === slug);
  const item = upcoming ?? past;
  if (!item) return <NotFoundPage />;
  const href = upcoming ? upcoming.registerHref : past!.recordingHref;
  return (
    <Shell path={`/webinars/${item.slug}`} title={item.title} description={item.description}>
      <p className="mt-6">{item.date}{upcoming && ` · ${upcoming.time} · ${upcoming.host}`}</p>
      {isSafeHttpsUrl(href) && <a href={href} className={linkClass}>{upcoming ? 'Register' : 'Watch recording'}</a>}
    </Shell>
  );
}

export function EventDetailPage() {
  const { slug } = useParams();
  const [result, setResult] = useState<EventsResult | null>(null);
  useEffect(() => {
    let active = true;
    fetchPublicEvents()
      .then((r) => active && setResult(r))
      .catch(() => active && setResult({ state: 'error' }));
    return () => { active = false; };
  }, []);

  if (!result || result.state === 'error') {
    return (
      <Shell path={`/events/${slug}`} title="Event"
        description={result ? 'We could not load this event. Please try again.' : 'Loading…'}>
        <Link to="/events" className={linkClass}>All events</Link>
      </Shell>
    );
  }
  const event = result.events.find((e) => e.slug === slug);
  if (!event) return <NotFoundPage />;
  return (
    <Shell path={`/events/${event.slug}`} title={event.title} description={event.description}>
      <p className="mt-6">{formatEventWhen(event.starts_at, event.ends_at)}</p>
      <Link to={`/events?event=${encodeURIComponent(event.slug)}`} className={linkClass}>Details and registration</Link>
    </Shell>
  );
}

// Add an entry only for a real customer who has given written permission.
const CASE_STUDIES: { slug: string; title: string; summary: string; story: string[] }[] = [];

export function CaseStudyDetailPage() {
  const { slug } = useParams();
  const study = CASE_STUDIES.find((c) => c.slug === slug);
  if (!study) return <NotFoundPage />;
  return (
    <Shell path={`/case-studies/${study.slug}`} title={study.title} description={study.summary}>
      {study.story.map((p) => <p key={p} className="mt-6">{p}</p>)}
    </Shell>
  );
}

export function PersianHomePage() {
  return (
    <Shell rtl path="/fa" title="Vireek به فارسی" description="نرم‌افزاری برای کسب‌وکارهای خدمات منزل: پاسخ به تماس، رزرو و اعزام کار، و دریافت پول.">
      <p className="mt-6">فعلاً فقط این صفحه‌ی معرفی فارسی است و بقیه‌ی سایت انگلیسی است.</p>
      <Link to="/" className={linkClass}>مشاهده‌ی سایت انگلیسی</Link>
    </Shell>
  );
}

export function AppearancePage() {
  return (
    <main className="mx-auto max-w-xl px-6 py-12">
      <h1 id="appearance-title" className="text-2xl font-semibold">Appearance</h1>
      <div className="mt-6"><ThemeSegmentedControl labelledBy="appearance-title" /></div>
      <Link to="/dashboard" className={linkClass}>Back to dashboard</Link>
    </main>
  );
}
