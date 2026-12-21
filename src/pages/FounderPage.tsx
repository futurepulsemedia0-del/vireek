import type { ReactNode } from 'react';
import { ArrowRight, Linkedin, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { Img } from '@/components/ui/Img';
import { ButtonAnchor, ButtonLink } from '@/components/ui/ButtonLink';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { container, eyebrow, h2, lead, panel, sectionY } from '@/components/home/sectionStyles';
import { useSEO } from '@/lib/seo';
import { FOUNDER_EMAIL, FOUNDER_LINKEDIN_URL, FOUNDER_NAME, FOUNDER_TITLE } from '@/lib/founder';
import { FOUNDER_PHOTO_HERO } from '@/lib/leadershipPeople';
import {
  FOUNDER_BUILD,
  FOUNDER_CONTACT,
  FOUNDER_EXPERTISE,
  FOUNDER_FAQ,
  FOUNDER_FUTURE,
  FOUNDER_HERO,
  FOUNDER_JOURNEY,
  FOUNDER_MESSAGE,
  FOUNDER_PHILOSOPHY,
  FOUNDER_PROFILE,
  FOUNDER_QUOTE,
  FOUNDER_SECTIONS,
  FOUNDER_STORY,
  FOUNDER_VISION,
} from '@/lib/founderProfile';

const URL = 'https://vireek.com/founder';

const mailto = (subject: string) => `mailto:${FOUNDER_EMAIL}?subject=${encodeURIComponent(subject)}`;

function Section({
  id,
  eyebrowText,
  title,
  intro,
  alt = false,
  children,
}: {
  id: string;
  eyebrowText: string;
  title: string;
  intro?: string;
  alt?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={`scroll-mt-24 border-t border-border ${sectionY} ${alt ? 'bg-bg-secondary/40' : ''}`}
    >
      <div className={container}>
        <p className={eyebrow}>{eyebrowText}</p>
        <h2 id={`${id}-heading`} className={h2}>{title}</h2>
        {intro && <p className={lead}>{intro}</p>}
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

/** Title + body tiles used for values, skills, principles, products. */
function TileGrid({ items, cols = 3 }: { items: { title: string; body: string }[]; cols?: 2 | 3 }) {
  return (
    <ul className={`grid gap-4 sm:grid-cols-2 ${cols === 3 ? 'lg:grid-cols-3' : ''}`}>
      {items.map((item) => (
        <li key={item.title} className={`${panel} p-6`}>
          <h3 className="text-base font-semibold text-text-primary">{item.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-text-secondary">{item.body}</p>
        </li>
      ))}
    </ul>
  );
}

export function FounderPage() {
  useSEO({
    title: FOUNDER_HERO.seoTitle,
    description: FOUNDER_HERO.seoDescription,
    canonical: URL,
    type: 'profile',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        '@id': `${URL}#profile`,
        url: URL,
        name: FOUNDER_HERO.seoTitle,
        description: FOUNDER_HERO.seoDescription,
        mainEntity: { '@id': `${URL}#person` },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Person',
        '@id': `${URL}#person`,
        name: FOUNDER_NAME,
        jobTitle: FOUNDER_TITLE,
        url: URL,
        image: `https://vireek.com${FOUNDER_PHOTO_HERO.src}`,
        email: FOUNDER_EMAIL,
        description: FOUNDER_PROFILE.paragraphs[0],
        sameAs: FOUNDER_LINKEDIN_URL ? [FOUNDER_LINKEDIN_URL] : [],
        worksFor: { '@type': 'Organization', name: 'Vireek', url: 'https://vireek.com' },
        knowsAbout: FOUNDER_EXPERTISE.skills.map((s) => s.title),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: FOUNDER_FAQ.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://vireek.com/' },
          { '@type': 'ListItem', position: 2, name: 'Leadership', item: 'https://vireek.com/leadership' },
          { '@type': 'ListItem', position: 3, name: FOUNDER_NAME, item: URL },
        ],
      },
    ],
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        {/* 1. Hero: name + title row, compact portrait left, biography right (corporate leadership-page layout) */}
        <section aria-labelledby="founder-hero-heading" className="pb-12 pt-6 sm:pb-20">
          <div className={container}>
            <nav aria-label="Breadcrumb" className="text-sm text-text-secondary">
              <ol className="flex flex-wrap items-center gap-2">
                <li><Link to="/leadership" className="focus-ring underline decoration-border underline-offset-4 hover:text-text-primary">Leadership</Link></li>
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="text-text-primary">{FOUNDER_NAME}</li>
              </ol>
            </nav>

            <header className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border pb-5">
              <h1 id="founder-hero-heading" className="flex items-center gap-2 font-display text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">
                {FOUNDER_NAME}
                <VerifiedBadge className="text-[0.6em]" />
              </h1>
              <p className="text-sm text-text-secondary sm:text-base">Founder and Chief Executive Officer, Vireek</p>
            </header>

            <div className="mt-8 grid gap-8 md:grid-cols-[15rem_1fr] md:gap-12 lg:grid-cols-[17rem_1fr] lg:gap-16">
              <div className="md:sticky md:top-28 md:self-start">
                <div className="aspect-[4/5] w-full max-w-[15rem] overflow-hidden rounded-lg border border-border bg-bg-tertiary md:max-w-none">
                  <Img
                    src={FOUNDER_PHOTO_HERO.src}
                    width={FOUNDER_PHOTO_HERO.width}
                    height={FOUNDER_PHOTO_HERO.height}
                    alt={`${FOUNDER_NAME}, ${FOUNDER_TITLE} of Vireek`}
                    priority
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              </div>

              <div className="max-w-3xl">
                <p className="font-display text-2xl font-medium leading-snug tracking-tight text-text-primary sm:text-[1.75rem] sm:leading-[1.3]">
                  {FOUNDER_HERO.headline}
                </p>
                <div className="mt-6 space-y-5 text-base leading-[1.75] text-text-primary/85 sm:text-[1.0625rem]">
                  {FOUNDER_PROFILE.paragraphs.map((p) => <p key={p}>{p}</p>)}
                </div>
                <div className="mt-8 flex flex-wrap gap-3">
                  <ButtonAnchor href="#connect" variant="primary" size="md">
                    Connect with Ali
                    <ArrowRight size={16} aria-hidden="true" />
                  </ButtonAnchor>
                  <ButtonAnchor href="#story" variant="secondary" size="md">Read the Story</ButtonAnchor>
                </div>
              </div>
            </div>

            <nav aria-label="On this page" className="mt-14 border-y border-border">
              <ul className="-mx-1 flex gap-1 overflow-x-auto px-1">
                {FOUNDER_SECTIONS.map((s) => (
                  <li key={s.id} className="shrink-0">
                    <a
                      href={`#${s.id}`}
                      className="focus-ring inline-flex min-h-[48px] items-center border-b-2 border-transparent px-3 text-sm font-medium text-text-secondary transition-colors hover:border-text-primary hover:text-text-primary"
                    >
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </section>

        {/* 2. Quick facts (the biography itself is in the hero) */}
        <Section id="profile" eyebrowText="Founder profile" title={FOUNDER_PROFILE.title}>
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {[...FOUNDER_PROFILE.facts, { label: 'Contact', value: FOUNDER_EMAIL }].map((f) => (
              <div key={f.label} className="bg-bg-secondary p-6">
                <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">{f.label}</dt>
                <dd className="mt-2 text-base text-text-primary">
                  {f.label === 'Contact' ? (
                    <a href={`mailto:${FOUNDER_EMAIL}`} className="focus-ring underline decoration-border underline-offset-4 hover:decoration-text-primary">{f.value}</a>
                  ) : (
                    f.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Section>

        {/* 3. Founding story */}
        <Section id="story" eyebrowText="The founding story" title={FOUNDER_STORY.title} alt>
          <ol className="space-y-12">
            {FOUNDER_STORY.chapters.map((c, i) => (
              <li key={c.title} className="grid gap-4 lg:grid-cols-[14rem_1fr] lg:gap-10">
                <div>
                  <p className="font-mono text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">Chapter {i + 1}</p>
                  <h3 className="mt-2 font-display text-xl font-semibold text-text-primary">{c.title}</h3>
                </div>
                <div className="max-w-3xl space-y-4 text-base leading-relaxed text-text-secondary sm:text-lg">
                  {c.paragraphs.map((p) => <p key={p}>{p}</p>)}
                </div>
              </li>
            ))}
          </ol>
        </Section>

        {/* 5. Featured quote */}
        <section aria-label="Featured quote" className={`border-t border-border ${sectionY}`}>
          <div className={container}>
            <figure className="mx-auto max-w-3xl text-center">
              <blockquote className="font-display text-2xl font-medium leading-snug tracking-tight text-text-primary sm:text-4xl">
                <p>&ldquo;{FOUNDER_QUOTE}&rdquo;</p>
              </blockquote>
              <figcaption className="mt-6 text-sm font-medium text-text-secondary">{FOUNDER_NAME}, {FOUNDER_TITLE}</figcaption>
            </figure>
          </div>
        </section>

        {/* 4. Vision, mission, values */}
        <Section id="vision" eyebrowText="Vision, mission & values" title={FOUNDER_VISION.title} alt>
          <div className="grid gap-4 lg:grid-cols-3">
            {([
              ['Vision', FOUNDER_VISION.vision],
              ['Mission', FOUNDER_VISION.mission],
              ['Purpose', FOUNDER_VISION.purpose],
            ] as const).map(([label, text]) => (
              <div key={label} className={`${panel} p-6`}>
                <h3 className="text-sm font-semibold uppercase tracking-[0.12em] text-text-secondary">{label}</h3>
                <p className="mt-3 text-base leading-relaxed text-text-primary">{text}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 max-w-3xl text-base leading-relaxed text-text-secondary sm:text-lg">
            <strong className="font-semibold text-text-primary">The bigger picture. </strong>
            {FOUNDER_VISION.biggerPicture}
          </p>
          <h3 className="mt-12 text-lg font-semibold text-text-primary">Core values</h3>
          <div className="mt-4"><TileGrid items={FOUNDER_VISION.values} /></div>
          <p className="mt-8 max-w-3xl text-base leading-relaxed text-text-secondary">
            <strong className="font-semibold text-text-primary">Our definition of success. </strong>
            {FOUNDER_VISION.success}
          </p>
        </Section>

        {/* 6. Journey & milestones */}
        <Section id="journey" eyebrowText="Journey & milestones" title={FOUNDER_JOURNEY.title} intro={FOUNDER_JOURNEY.intro}>
          <ol className="relative space-y-8 border-l border-border pl-6 sm:pl-8">
            {FOUNDER_JOURNEY.milestones.map((m) => (
              <li key={m.title} className="relative">
                <span aria-hidden="true" className="absolute -left-[1.9rem] top-1.5 h-3 w-3 rounded-full border-2 border-border bg-bg-primary sm:-left-[2.4rem]" />
                <p className="font-mono text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">{m.when}</p>
                <h3 className="mt-1 text-lg font-semibold text-text-primary">{m.title}</h3>
                <p className="mt-2 max-w-3xl text-base leading-relaxed text-text-secondary">{m.body}</p>
              </li>
            ))}
          </ol>
          <h3 className="mt-14 text-lg font-semibold text-text-primary">{FOUNDER_JOURNEY.lessonsTitle}</h3>
          <p className="mt-2 max-w-3xl text-base text-text-secondary">{FOUNDER_JOURNEY.lessonsIntro}</p>
          <div className="mt-4"><TileGrid items={FOUNDER_JOURNEY.lessons} cols={2} /></div>
        </Section>

        {/* 7 + 10. Expertise & credentials */}
        <Section id="expertise" eyebrowText="Expertise & experience" title={FOUNDER_EXPERTISE.title} intro={FOUNDER_EXPERTISE.intro} alt>
          <TileGrid items={FOUNDER_EXPERTISE.skills} />
          <h3 className="mt-12 text-lg font-semibold text-text-primary">Credentials & foundations</h3>
          <div className="mt-4"><TileGrid items={FOUNDER_EXPERTISE.credentials} /></div>
        </Section>

        {/* 8. Leadership & philosophy */}
        <Section id="philosophy" eyebrowText="Leadership & philosophy" title={FOUNDER_PHILOSOPHY.title} intro={FOUNDER_PHILOSOPHY.intro}>
          <TileGrid items={FOUNDER_PHILOSOPHY.principles} />
          <div className="mt-8 grid gap-4 lg:grid-cols-2">
            <div className={`${panel} p-6`}>
              <h3 className="text-base font-semibold text-text-primary">Technology philosophy</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary">{FOUNDER_PHILOSOPHY.technology}</p>
            </div>
            <div className={`${panel} p-6`}>
              <h3 className="text-base font-semibold text-text-primary">Culture Ali intends to build</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary">{FOUNDER_PHILOSOPHY.culture}</p>
            </div>
          </div>
        </Section>

        {/* 9. Future */}
        <Section id="future" eyebrowText="The future of Vireek" title={FOUNDER_FUTURE.title} intro={FOUNDER_FUTURE.intro} alt>
          <div className="grid gap-4 lg:grid-cols-2">
            {FOUNDER_FUTURE.phases.map((p) => (
              <div key={p.range} className={`${panel} p-6`}>
                <p className="font-mono text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">{p.range}</p>
                <h3 className="mt-1 text-lg font-semibold text-text-primary">{p.title}</h3>
                <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-text-secondary marker:text-border">
                  {p.points.map((pt) => <li key={pt}>{pt}</li>)}
                </ul>
              </div>
            ))}
          </div>

          <h3 className="mt-12 text-lg font-semibold text-text-primary">{FOUNDER_FUTURE.expansionTitle}</h3>
          <ol className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FOUNDER_FUTURE.expansion.map((e) => (
              <li key={e.range} className={`${panel} p-5`}>
                <p className="font-mono text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">{e.range}</p>
                <p className="mt-2 text-sm font-semibold text-text-primary">{e.title}</p>
                {e.points.map((pt) => <p key={pt} className="mt-1 text-sm text-text-secondary">{pt}</p>)}
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-3xl text-base leading-relaxed text-text-secondary">{FOUNDER_FUTURE.readiness}</p>

          <h3 className="mt-12 text-lg font-semibold text-text-primary">Three layers, one vision</h3>
          <ol className="mt-4 grid gap-4 lg:grid-cols-3">
            {FOUNDER_FUTURE.layers.map((l, i) => (
              <li key={l.title} className={`${panel} p-6`}>
                <p className="font-mono text-xs font-medium text-text-secondary">0{i + 1}</p>
                <h4 className="mt-2 text-base font-semibold text-text-primary">{l.title}</h4>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">{l.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-3xl text-base text-text-secondary">{FOUNDER_FUTURE.layersClosing}</p>
          <p role="note" className="mt-8 max-w-3xl rounded-xl border border-border bg-bg-tertiary p-4 text-sm leading-relaxed text-text-secondary">
            <strong className="font-semibold text-text-primary">Note: </strong>
            {FOUNDER_FUTURE.disclaimer}
          </p>
        </Section>

        {/* 11. Behind the build */}
        <Section id="building" eyebrowText="Behind the build" title={FOUNDER_BUILD.title} intro={FOUNDER_BUILD.intro}>
          <TileGrid items={FOUNDER_BUILD.items} />
          <h3 className="mt-12 text-lg font-semibold text-text-primary">{FOUNDER_BUILD.industriesTitle}</h3>
          <ul className="mt-4 flex flex-wrap gap-2">
            {FOUNDER_BUILD.industries.map((i) => (
              <li key={i} className="rounded-full border border-border bg-bg-secondary px-3 py-1.5 text-sm text-text-primary">{i}</li>
            ))}
          </ul>
          <p className="mt-6 max-w-3xl text-sm leading-relaxed text-text-secondary">
            {FOUNDER_BUILD.note}{' '}
            <Link to="/roadmap" className="focus-ring font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary">See the roadmap</Link>
          </p>
        </Section>

        {/* 12. FAQ */}
        <Section id="faq" eyebrowText="Frequently asked questions" title="Questions, answered." alt>
          <div className="max-w-3xl divide-y divide-border rounded-2xl border border-border bg-bg-secondary">
            {FOUNDER_FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-4 sm:px-6">
                <summary className="focus-ring flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 text-left text-base font-semibold text-text-primary [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden="true" className="text-text-secondary transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 pb-2 text-base leading-relaxed text-text-secondary">{f.a}</p>
              </details>
            ))}
          </div>
        </Section>

        {/* 13. Message from the founder */}
        <Section id="message" eyebrowText="A message from the founder" title={FOUNDER_MESSAGE.title}>
          <div className="max-w-3xl space-y-5 text-base leading-relaxed text-text-secondary sm:text-lg">
            {FOUNDER_MESSAGE.paragraphs.map((p) => <p key={p}>{p}</p>)}
<div className="pt-4">
  <Img
    src="/brand/ali-sina-signature.webp"
    width={2400}
    height={1675}
    alt={`Signature of ${FOUNDER_MESSAGE.signature[0]}`}
    placeholder={false}
    className="h-auto w-full max-w-[18rem] select-none dark:invert sm:max-w-[22rem]"
  />
  <p className="mt-3 font-semibold text-text-primary">
    {FOUNDER_MESSAGE.signature[0]}
    <br />
    <span className="font-normal text-text-secondary">{FOUNDER_MESSAGE.signature[1]}</span>
  </p>
</div>
          </div>
        </Section>

        {/* 14. Connect */}
        <Section id="connect" eyebrowText="Connect & explore Vireek" title={FOUNDER_CONTACT.title} intro={FOUNDER_CONTACT.intro} alt>
          <p className="text-base text-text-secondary">
            Choose a topic to start an email to{' '}
            <a href={`mailto:${FOUNDER_EMAIL}`} className="focus-ring font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary">
              {FOUNDER_EMAIL}
            </a>
            .
          </p>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {FOUNDER_CONTACT.topics.map((t) => (
              <li key={t}>
                <a
                  href={mailto(t)}
                  aria-label={`Email Ali: ${t}`}
                  className={`${panel} focus-ring group flex min-h-[64px] items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-bg-tertiary`}
                >
                  <span className="text-sm font-semibold text-text-primary sm:text-base">{t}</span>
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-text-primary transition-colors group-hover:bg-bg-secondary">
                    <Mail size={16} aria-hidden="true" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <ButtonAnchor href={mailto('Hello Ali')} variant="primary" size="lg">
              Connect with Ali
              <ArrowRight size={16} aria-hidden="true" />
            </ButtonAnchor>
            {FOUNDER_LINKEDIN_URL && (
              <ButtonAnchor href={FOUNDER_LINKEDIN_URL} target="_blank" rel="noopener noreferrer" variant="secondary" size="lg">
                <Linkedin size={16} aria-hidden="true" />
                LinkedIn
                <span className="sr-only"> (opens in a new tab)</span>
              </ButtonAnchor>
            )}
          </div>

          <nav aria-label="Explore Vireek" className="mt-12 flex flex-wrap gap-3 border-t border-border pt-8">
            <ButtonLink to="/about" variant="ghost" size="sm">About</ButtonLink>
            <ButtonLink to="/manifesto" variant="ghost" size="sm">Vision</ButtonLink>
            <ButtonLink to="/leadership" variant="ghost" size="sm">Leadership</ButtonLink>
            <ButtonLink to="/platform" variant="ghost" size="sm">Products</ButtonLink>
          </nav>
        </Section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
