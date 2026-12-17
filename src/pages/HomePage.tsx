import { Component, Suspense, lazy, useMemo, type ReactNode } from 'react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { Hero } from '@/components/home/Hero';
import { SkyHero } from '@/components/home/SkyHero';
import { IntegrationsMarquee } from '@/components/sections/IntegrationsMarquee';
import { StickyMobileCta } from '@/components/home/StickyMobileCta';
import { useSEO } from '@/lib/seo';
import { useScrollDepthTracking } from '@/lib/homeAnalytics';
import { HOME_FAQS, HOME_SEO, SARAH_SAMPLE_AUDIO, SITE_URL } from '@/lib/homeContent';
import { LIVE_DEMO_SECTION_ID } from '@/lib/site';

// Everything below the fold is code-split so the hero paints without waiting on it.
const CostOfSilence = lazy(() => import('@/components/home/CostOfSilence').then((m) => ({ default: m.CostOfSilence })));
const PlatformMap = lazy(() => import('@/components/home/PlatformMap').then((m) => ({ default: m.PlatformMap })));
const Spotlight = lazy(() => import('@/components/home/Spotlight').then((m) => ({ default: m.Spotlight })));
const HowItWorks = lazy(() => import('@/components/home/HowItWorks').then((m) => ({ default: m.HowItWorks })));
const LiveDemo = lazy(() => import('@/components/sections/LiveDemo').then((m) => ({ default: m.LiveDemo })));
const ProductProof = lazy(() => import('@/components/home/ProductProof').then((m) => ({ default: m.ProductProof })));
const StackingShowcase = lazy(() => import('@/components/home/StackingShowcase').then((m) => ({ default: m.StackingShowcase })));
const FoundingProgram = lazy(() => import('@/components/home/FoundingProgram').then((m) => ({ default: m.FoundingProgram })));
const HomePricing = lazy(() => import('@/components/home/HomePricing').then((m) => ({ default: m.HomePricing })));
const HomeFaq = lazy(() => import('@/components/home/HomeFaq').then((m) => ({ default: m.HomeFaq })));
const SampleCall = lazy(() => import('@/components/home/SampleCall').then((m) => ({ default: m.SampleCall })));
const FounderNote = lazy(() => import('@/components/home/FounderNote').then((m) => ({ default: m.FounderNote })));
const ComparePreview = lazy(() => import('@/components/home/ComparePreview').then((m) => ({ default: m.ComparePreview })));
const ShadowModeSection = lazy(() => import('@/components/home/ShadowModeSection').then((m) => ({ default: m.ShadowModeSection })));
const TrustProof = lazy(() => import('@/components/home/TrustProof').then((m) => ({ default: m.TrustProof })));
const ProofLinks = lazy(() => import('@/components/home/ProofLinks').then((m) => ({ default: m.ProofLinks })));
const ExploreShowcase = lazy(() => import('@/components/home/ExploreShowcase').then((m) => ({ default: m.ExploreShowcase })));
const FinalCta = lazy(() => import('@/components/home/FinalCta').then((m) => ({ default: m.FinalCta })));
const HorizonGlobe = lazy(() => import('@/components/home/HorizonGlobe').then((m) => ({ default: m.HorizonGlobe })));
const ScenarioWall = lazy(() => import('@/components/home/ScenarioWall').then((m) => ({ default: m.ScenarioWall })));
const CallsInTheDark = lazy(() => import('@/components/home/CallsInTheDark').then((m) => ({ default: m.CallsInTheDark })));
const EmergencyPanels = lazy(() => import('@/components/home/EmergencyPanels').then((m) => ({ default: m.EmergencyPanels })));
const JobAnatomy = lazy(() => import('@/components/home/JobAnatomy').then((m) => ({ default: m.JobAnatomy })));
const SarahBoundaries = lazy(() => import('@/components/home/SarahBoundaries').then((m) => ({ default: m.SarahBoundaries })));

/** A section whose chunk fails to load (offline, new deploy) disappears instead of blanking the whole page. */
class SectionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Reserves space while a lazy section loads, so nothing below shifts when it arrives (CLS).
 * `anchorId` keeps in-page links working before the section has loaded.
 */
function Slot({ minHeight, anchorId, children }: { minHeight: number; anchorId?: string; children: ReactNode }) {
  return (
    <SectionBoundary>
      <Suspense fallback={<div id={anchorId} aria-hidden="true" style={{ minHeight }} />}>{children}</Suspense>
    </SectionBoundary>
  );
}

/**
 * Homepage order: sky hero → hero → integrations/trades → live demo → sample call → what Sarah does →
 * calls in the dark → cost of silence → emergencies by trade → feature tour → platform map → how it works →
 * horizon globe (any field, any hour) → job anatomy → product proof → stacking showcase → founding customers →
 * founder note → scenario wall → compare (/compare) → shadow mode (zero risk) → trust & security (claims-gated) →
 * pricing → FAQ → proof links (/calculator, /trust, /open-voice-benchmark) → explore → final CTA.
 * Organization + SoftwareApplication JSON-LD are static in index.html (crawlers see them without JS);
 * FAQPage JSON-LD is generated here from the same HOME_FAQS the page renders.
 */
export function HomePage() {
  const jsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: HOME_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    }),
    [],
  );

  useSEO({
    title: HOME_SEO.title,
    description: HOME_SEO.description,
    canonical: `${SITE_URL}/`,
    jsonLd,
  });

  useScrollDepthTracking();

  return (
    <>
      <Header />
      <main id="main" tabIndex={-1}>
        <SkyHero />
        <Hero />
        <IntegrationsMarquee />
        <Slot minHeight={760} anchorId={LIVE_DEMO_SECTION_ID}><LiveDemo /></Slot>
        {SARAH_SAMPLE_AUDIO && <Slot minHeight={760} anchorId="sample-call"><SampleCall /></Slot>}
        <Slot minHeight={760} anchorId="what-sarah-does"><SarahBoundaries /></Slot>
        <Slot minHeight={780} anchorId="calls-in-the-dark"><CallsInTheDark /></Slot>
        <Slot minHeight={640}><CostOfSilence /></Slot>
        <Slot minHeight={760} anchorId="emergencies"><EmergencyPanels /></Slot>
        <Slot minHeight={830} anchorId="tour"><Spotlight /></Slot>
        <Slot minHeight={1100} anchorId="platform"><PlatformMap /></Slot>
        <Slot minHeight={520}><HowItWorks /></Slot>
        <Slot minHeight={860} anchorId="everywhere"><HorizonGlobe /></Slot>
        <Slot minHeight={800} anchorId="job-anatomy"><JobAnatomy /></Slot>
        <Slot minHeight={620}><ProductProof /></Slot>
        <Slot minHeight={1200}><StackingShowcase /></Slot>
        <Slot minHeight={360}><FoundingProgram /></Slot>
        <Slot minHeight={0}><FounderNote /></Slot>
        <Slot minHeight={900}><ScenarioWall /></Slot>
        <Slot minHeight={620} anchorId="compare"><ComparePreview /></Slot>
        <Slot minHeight={640} anchorId="shadow-mode"><ShadowModeSection /></Slot>
        <Slot minHeight={720} anchorId="trust"><TrustProof /></Slot>
        <Slot minHeight={760} anchorId="pricing"><HomePricing /></Slot>
        <Slot minHeight={720} anchorId="faq"><HomeFaq /></Slot>
        <Slot minHeight={460} anchorId="proof"><ProofLinks /></Slot>
        <Slot minHeight={720}><ExploreShowcase /></Slot>
        <Slot minHeight={380}><FinalCta /></Slot>
      </main>
      <Footer />
      <StickyMobileCta />
      <CookieConsent />
    </>
  );
}
