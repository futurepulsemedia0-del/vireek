import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { useSEO } from '@/lib/seo';
import { eyebrowClass, sectionHeadingClass, bodyClass } from '@/lib/motion';
import type { InfoPageContent } from '@/lib/infoPages';
import { parseEnabledHosts } from '@/lib/hosts';
import { INVESTORS_APPROVAL, investorsRedirect, isInvestorsReady } from '@/lib/investorsRoutes';

const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

export function InfoPage({ page }: { page: InfoPageContent }) {
  useSEO({
    title: `${page.title} | Vireek`,
    description: page.description,
    canonical: `https://vireek.com${page.path}`,
  });

  // In-app navigation never reaches the Worker, so the move to investors.vireek.com is repeated here.
  useEffect(() => {
    if (!ENABLED.has('investors')) return;
    const to = investorsRedirect(new URL(`${window.location.origin}${page.path}`), 'GET', isInvestorsReady(INVESTORS_APPROVAL));
    if (to) window.location.replace(to);
  }, [page.path]);

  const { href, label } = page.cta;
  const ctaClass =
    'inline-block rounded-lg border border-current px-6 py-3 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-6 pb-24 pt-32">
        <p className={eyebrowClass}>{page.eyebrow}</p>
        <h1 className={sectionHeadingClass}>{page.title}</h1>
        <p className={`${bodyClass} mt-4`}>{page.description}</p>
        {page.sections.map(([heading, body]) => (
          <section key={heading} className="mt-12">
            <h2 className="text-xl font-semibold">{heading}</h2>
            <p className={`${bodyClass} mt-3`}>{body}</p>
          </section>
        ))}
        <div className="mt-14">
          {href.startsWith('/') ? (
            <Link to={href} className={ctaClass}>{label}</Link>
          ) : (
            <a href={href} className={ctaClass}>{label}</a>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
