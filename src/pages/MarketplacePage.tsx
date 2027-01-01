import { Link } from 'react-router-dom';
import { ArrowRight, Mail } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { Button } from '@/components/ui/Button';
import { useSEO } from '@/lib/seo';
import { marketplaceCanonical } from '@/lib/marketplaceHost';
import { eyebrowClass, sectionHeadingClass, bodyClass } from '@/lib/motion';
import { MarketplaceExplorer } from '@/components/marketplace-home/MarketplaceExplorer';
import { MARKETPLACE_SUBMISSION_EMAIL } from '@/lib/marketplace';

function SEO() {
  useSEO({
    title: 'App Marketplace | Vireek',
    description:
      'Browse apps and integrations built for Vireek by our team and by partners, and list your own app in the Vireek Marketplace.',
    canonical: marketplaceCanonical(),
  });
  return null;
}

export function MarketplacePage() {
  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen overflow-hidden bg-bg-primary pt-20 text-text-primary sm:pt-24">
        <MarketplaceExplorer />

        {/* Submit an app CTA */}
        <section className="px-5 pb-24 sm:px-6">
          <div className="mx-auto max-w-4xl rounded-[2rem] border border-border bg-bg-secondary p-8 text-center shadow-card dark:shadow-card-dark sm:p-12">
            <p className={eyebrowClass()}>For partners</p>
            <h2 className={`${sectionHeadingClass()} mt-3`}>List your app in the Vireek Marketplace</h2>
            <p className={`${bodyClass()} mx-auto mt-4 max-w-xl`}>
              Built something that connects to Vireek? Tell us what it does and who it's for. Every
              submission is reviewed by our team before it goes live. There's no self-serve
              publishing yet, so a real person will get back to you.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <a href={`mailto:${MARKETPLACE_SUBMISSION_EMAIL}?subject=${encodeURIComponent('Marketplace app submission')}`}>
                <Button variant="primary" size="lg">
                  <Mail className="h-4 w-4" /> Submit Your App
                </Button>
              </a>
              <Link to="/docs">
                <Button variant="secondary" size="lg">
                  Read the API Docs <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
