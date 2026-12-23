import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { AboutShowcase } from '@/components/about/AboutShowcase';
import { AboutLibrary } from '@/components/about/AboutLibrary';
import { useSEO } from '@/lib/seo';
import { ABOUT_DEEP } from '@/lib/deepContent/about';
import { ABOUT_HORIZONS, ABOUT_PURPOSE, ABOUT_STORY, ABOUT_VALUES } from '@/lib/about/aboutContent';

const PRIMARY =
  'focus-ring inline-flex min-h-11 items-center justify-center rounded-control bg-text-primary px-6 font-medium text-text-inverse hover:opacity-90';
const TEXT_LINK = 'focus-ring inline-flex min-h-11 items-center text-text-primary underline underline-offset-4';
const H2 = 'font-sans text-3xl font-semibold tracking-tight text-text-primary';

export function AboutPage() {
  useSEO({
    title: 'About Vireek — Built for Home Service Contractors',
    description: 'Learn why Vireek was built specifically for home service businesses and how Sarah helps contractors handle more calls without adding a traditional receptionist.',
    canonical: 'https://vireek.com/about',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <section className="px-6 pb-14 pt-10 md:pt-16">
          <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.45fr_1fr] lg:gap-20">
            <h1 className="text-balance font-sans text-display-xl font-semibold text-text-primary md:text-display-2xl md:font-semibold">
              Every caller deserves an answer
            </h1>
            <div className="lg:pt-2">
              <p className="text-xl leading-8 text-text-primary">
                Vireek builds Sarah, an AI voice receptionist for home-service businesses, so a ringing phone does not turn into a lost job.
              </p>
              <Link to="/login" className={`${PRIMARY} mt-6`}>Start free trial</Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="about-purpose" className="px-6 pb-16">
          <div className="mx-auto max-w-6xl">
            <h2 id="about-purpose" className="mb-4 font-sans text-sm font-medium text-text-secondary">Our purpose</h2>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {ABOUT_PURPOSE.map((item) => (
                <li key={item.title} className="border-t border-border-strong pt-4">
                  <h3 className="font-semibold text-text-primary">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-text-secondary">{item.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <AboutShowcase />

        <section aria-labelledby="about-story" className="px-6 py-16 md:py-24">
          <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1fr_1.65fr]">
            <h2 id="about-story" className={H2}>Why we started</h2>
            <div className="max-w-2xl space-y-6 text-xl leading-9 text-text-primary">
              {ABOUT_STORY.map((p) => (
                <p key={p}>{p}</p>
              ))}
              <div className="flex flex-wrap items-center gap-x-6 text-base">
                <Link to="/founder" className={TEXT_LINK}>Meet the founder</Link>
                <Link to="/leadership" className={TEXT_LINK}>Team and advisors</Link>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="about-values" className="px-6">
          <div className="mx-auto grid max-w-6xl gap-10 border-t border-border-strong pt-10 lg:grid-cols-[1fr_1.65fr]">
            <div>
              <h2 id="about-values" className={H2}>What we value and how we act</h2>
              <p className="mt-4 max-w-sm text-text-secondary">
                These are the rules we hold ourselves to when we decide what to build, what to say and what to leave out.
              </p>
            </div>
            <ul className="grid gap-x-8 gap-y-9 sm:grid-cols-2">
              {ABOUT_VALUES.map((v) => (
                <li key={v.title}>
                  <h3 className="text-lg font-semibold text-text-primary">{v.title}</h3>
                  <p className="mt-2 leading-7 text-text-secondary">{v.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="about-next" className="px-6 pt-20 md:pt-28">
          <div className="mx-auto max-w-6xl">
            <h2 id="about-next" className={H2}>Where we’re headed</h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {ABOUT_HORIZONS.map((h) => (
                <li key={h.title} className="border-t border-border-strong pt-4">
                  <h3 className="text-lg font-semibold text-text-primary">{h.title}</h3>
                  <p className="mt-2 leading-7 text-text-secondary">{h.body}</p>
                </li>
              ))}
            </ol>
            <Link to="/roadmap" className={`${TEXT_LINK} mt-4`}>Read the roadmap</Link>
          </div>
        </section>

        <AboutLibrary data={ABOUT_DEEP} />

        <section aria-labelledby="about-cta" className="bg-bg-tertiary px-6 py-20 text-center">
          <h2 id="about-cta" className={H2}>Hear how Sarah handles your calls</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-text-secondary">
            Try her on your own call types and judge from what you hear.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-6">
            <Link to="/login" className={PRIMARY}>Start free trial</Link>
            <Link to="/pricing" className={TEXT_LINK}>View pricing</Link>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
