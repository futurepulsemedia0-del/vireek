import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { BackButton } from '@/components/ui/BackButton';
import { CookieConsent } from '@/components/CookieConsent';
import { useSEO } from '@/lib/seo';
import { LeaderFeature } from '@/components/leadership/LeaderFeature';
import { LEADERSHIP_PEOPLE } from '@/lib/leadershipPeople';
import { FOUNDER_PROFILE } from '@/lib/founderProfile';

const rowClass = 'grid gap-3 border-t border-border py-8 md:grid-cols-[14rem_1fr] md:gap-10';
const rowLink =
  'focus-ring mt-3 inline-flex min-h-[44px] items-center text-base font-medium text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary';

export function LeadershipPage() {
  useSEO({
    title: 'Leadership & Advisors | Vireek',
    description: 'The people behind Vireek — founder, advisors, and the customers helping shape the roadmap.',
    canonical: 'https://vireek.com/leadership',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen overflow-hidden bg-bg-primary pt-24">
        {/* Hero */}
        <div className="mx-auto max-w-6xl px-6 pb-10 pt-6">
          <BackButton fallback="/about" />
          <h1 className="mt-8 font-display text-4xl font-semibold tracking-tight text-text-primary sm:text-5xl">
            Leadership
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-text-secondary">
            The people building Vireek and shaping where it goes.
          </p>
        </div>

        <section aria-label="Founder and leadership team" className="mx-auto max-w-6xl space-y-16 px-6 pb-20">
          {LEADERSHIP_PEOPLE.map((person) => (
            <LeaderFeature
              key={person.slug}
              person={person}
              bio={person.group === 'founder' ? FOUNDER_PROFILE.paragraphs.slice(1) : []}
            />
          ))}
        </section>

        <div className="mx-auto max-w-6xl px-6 pb-10">
          <section aria-labelledby="advisors-heading" className={rowClass}>
            <h2 id="advisors-heading" className="font-display text-xl font-semibold text-text-primary">Advisors</h2>
            <div className="max-w-2xl">
              <p className="text-base leading-relaxed text-text-secondary">
                We haven&rsquo;t added formal advisors yet. If you know home-service operations, the trades or
                field-service software well and want to help shape Vireek, we&rsquo;d like to talk.
              </p>
              <a href="mailto:ali@vireek.com?subject=Advisor%20Interest" className={rowLink}>
                Ask about advising
              </a>
            </div>
          </section>

          <section aria-labelledby="board-heading" className={`${rowClass} border-b`}>
            <h2 id="board-heading" className="font-display text-xl font-semibold text-text-primary">
              Customer Advisory Board
            </h2>
            <div className="max-w-2xl">
              <p className="text-base leading-relaxed text-text-secondary">
                The board doesn&rsquo;t exist yet. We&rsquo;re forming a small group of active customers who will
                give input on what we build before it ships.
              </p>
              <a href="mailto:ali@vireek.com?subject=Customer%20Advisory%20Board" className={rowLink}>
                Apply to join
              </a>
            </div>
          </section>
        </div>
        {/* Link back to the full story */}
        <section className="px-6 pb-20 pt-4 text-center">
          <Link
            to="/about"
            className="focus-ring inline-flex items-center gap-2 text-sm font-semibold text-text-secondary transition-colors hover:text-accent"
          >
            Read the full story behind Vireek
            <ArrowRight size={14} />
          </Link>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
