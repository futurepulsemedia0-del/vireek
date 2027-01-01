import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { MarketplaceExperience } from '@/components/marketplace/MarketplaceExperience';
import { useSEO } from '@/lib/seo';
import { marketplaceCanonical } from '@/lib/marketplaceHost';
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
      <main className="min-h-screen bg-bg-primary pt-20 text-text-primary sm:pt-24">
        <MarketplaceExperience />
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
