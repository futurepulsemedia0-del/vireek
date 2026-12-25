import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { VireekMark } from '@/components/brand/VireekMark';
import { Construction } from '@/components/brand/guide/Construction';
import { GuideNav } from '@/components/brand/guide/GuideNav';
import { LogoAssets } from '@/components/brand/guide/LogoAssets';
import { LivePalette } from '@/components/brand/guide/LivePalette';
import { Misuse } from '@/components/brand/guide/Misuse';
import { INK, MIN_SIZES, PRODUCT_NAMES, USAGE_DO, USAGE_DONT, VOICE } from '@/components/brand/guide/content';
import { NAMING_RULES } from '@/lib/brand/brandConfig';
import { useSEO } from '@/lib/seo';

const LINK = 'focus-ring inline-flex min-h-11 items-center text-text-primary underline underline-offset-4';

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-36 border-t border-border-strong py-12 md:py-16 lg:scroll-mt-28">
      <h2 id={`${id}-title`} className="font-display text-3xl font-semibold tracking-tight text-text-primary">{title}</h2>
      {intro && <p className="mt-3 max-w-2xl text-text-secondary">{intro}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Rules({ title, items, ok }: { title: string; items: readonly string[]; ok: boolean }) {
  const Icon = ok ? Check : X;
  return (
    <div>
      <h3 className="text-lg font-semibold text-text-primary">{title}</h3>
      <ul className="mt-3 space-y-3 text-text-secondary">
        {items.map((item) => (
          <li key={item} className="flex gap-3">
            <Icon size={18} aria-hidden="true" className={`mt-1 shrink-0 ${ok ? 'text-success' : 'text-danger'}`} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BrandPage() {
  useSEO({
    title: 'Brand Guidelines — Vireek',
    description: 'Download the Vireek logo and see how to use the name, colors, typography and voice.',
    canonical: 'https://vireek.com/brand',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <section className="px-3 md:px-6">
          <div className="mx-auto max-w-7xl rounded-surface px-6 pb-10 pt-12 md:px-14 md:pt-20" style={{ backgroundColor: INK }}>
            <h1 className="max-w-3xl text-balance font-display text-display-xl font-semibold text-static-white md:text-display-2xl md:font-semibold">
              One name, one mark, used with care
            </h1>
            <img src="/brand/vireek-wordmark-white.svg" alt="Vireek" width={560} height={120} className="mt-12 h-auto w-full md:mt-20" />
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] px-6 pt-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-16 lg:pt-16">
          <GuideNav />
          <div className="min-w-0 pb-20">
            <Section id="logo" title="The logo" intro="Pick the version with the strongest contrast. PNG files are made in your browser at 2048 px wide.">
              <LogoAssets />
            </Section>

            <Section id="construction" title="Construction and space" intro="Keep a clear margin of x on every side, where x is half the height of the V.">
              <Construction />
              <table className="mt-8 w-full text-start text-sm">
                <caption className="pb-2 text-start text-lg font-semibold text-text-primary">Minimum sizes</caption>
                <thead>
                  <tr className="border-b border-border-strong text-text-primary">
                    {['Version', 'Screen', 'Print'].map((h) => (
                      <th key={h} scope="col" className="py-3 text-start">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-text-secondary">
                  {MIN_SIZES.map((m) => (
                    <tr key={m.name} className="border-b border-border">
                      <th scope="row" className="py-3 text-start font-medium text-text-primary">{m.name}</th>
                      <td>{m.digital}</td>
                      <td>{m.print}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section id="misuse" title="Misuse" intro="The mark only works when it stays the same everywhere.">
              <Misuse />
            </Section>

            <Section id="color" title="Color" intro="The logo is one colour. Select a swatch to copy its value.">
              <LivePalette />
            </Section>

            <Section id="type" title="Typography">
              <dl className="divide-y divide-border">
                <div className="grid gap-3 py-6 md:grid-cols-[12rem_1fr]">
                  <dt className="text-text-secondary">Source Serif 4<br />Headings</dt>
                  <dd className="font-display text-4xl font-semibold leading-tight text-text-primary">Every caller deserves an answer</dd>
                </div>
                <div className="grid gap-3 py-6 md:grid-cols-[12rem_1fr]">
                  <dt className="text-text-secondary">Source Serif 4<br />Text</dt>
                  <dd className="leading-8 text-text-primary">The greeting, services, hours and service area are yours. Sarah works from what you give her.</dd>
                </div>
              </dl>
            </Section>

            <Section id="motion" title="The animated mark" intro="Use it once per screen, where a person is already pausing. Headers, favicons, emails and anything under 32 px use the still files. It stays still when reduced motion is on.">
              <div className="flex justify-center rounded-surface border border-border bg-bg-secondary py-12">
                <VireekMark size={280} className="h-auto w-[clamp(180px,60vw,280px)]" intro="always" interactive label="Vireek animated mark" />
              </div>
            </Section>

            <Section id="names" title="Names" intro="Product names are written in full.">
              <ul className="grid grid-cols-2 gap-4">
                {PRODUCT_NAMES.map((n) => (
                  <li key={n} className="rounded-surface bg-bg-tertiary px-4 py-8 text-center text-xl font-semibold text-text-primary">{n}</li>
                ))}
              </ul>
              <dl className="mt-8 divide-y divide-border">
                {NAMING_RULES.map((r) => (
                  <div key={r.rule} className="grid gap-2 py-5 md:grid-cols-[10rem_1fr_1fr] md:gap-6">
                    <dt className="font-semibold text-text-primary">{r.rule}</dt>
                    <dd className="text-text-primary"><span className="sr-only">Do: </span>{r.do}</dd>
                    <dd className="text-text-secondary">Avoid: {r.dont}</dd>
                  </div>
                ))}
              </dl>
            </Section>

            <Section id="voice" title="Voice">
              <ul className="grid gap-8 sm:grid-cols-2">
                {VOICE.map((v) => (
                  <li key={v.title} className="border-t border-border pt-4">
                    <h3 className="text-lg font-semibold text-text-primary">{v.title}</h3>
                    <p className="mt-2 text-text-secondary">{v.body}</p>
                  </li>
                ))}
              </ul>
            </Section>

            <Section id="usage" title="Using our brand" intro="This is a summary. The Trademark Policy is what applies, including what needs written permission.">
              <div className="grid gap-10 md:grid-cols-2">
                <Rules title="Do" items={USAGE_DO} ok />
                <Rules title="Don’t" items={USAGE_DONT} ok={false} />
              </div>
              <div className="mt-8 flex flex-wrap gap-x-6">
                <Link to="/trademark-policy" className={LINK}>Read the Trademark Policy</Link>
                <Link to="/press" className={LINK}>Press and media</Link>
                <a href="mailto:ali@vireek.com" className={LINK}>ali@vireek.com</a>
              </div>
            </Section>
          </div>
        </div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
