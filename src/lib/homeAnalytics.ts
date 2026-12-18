// Recreated: verify against original intent (recovered verbatim from homepage-redesign.patch)
import { useEffect } from 'react';
import { trackEvent } from '@/lib/analytics';

/**
 * Homepage analytics. Every call goes through trackEvent(), which is a no-op until the visitor has
 * granted analytics consent in CookieConsent — nothing here can fire before consent.
 * Every event and property used here must be registered in src/lib/analyticsEvents.ts (and listed in
 * docs/analytics/tracking-plan.md); unregistered events are dropped by the runtime guard.
 */
export type HomeCtaId =
  | 'hero_primary'
  | 'hero_demo'
  | 'header_primary'
  | 'sticky_primary'
  | 'sticky_call'
  | 'calculator_primary'
  | 'pricing_plan'
  | 'founding_primary'
  | 'final_primary'
  | 'final_call'
  | 'tour_cta'
  | 'demo_tab'
  | 'demo_call'
  | 'demo_primary';

/** Optional, registered refinements of a CTA click. Keys are written out in trackHomeCta so the analytics lint can verify them. */
export interface HomeCtaExtra {
  target?: string;
  source?: string;
  offer?: string;
}

export function trackHomeCta(id: HomeCtaId, extra: HomeCtaExtra = {}) {
  trackEvent('home_cta_click', { cta_id: id, target: extra.target, source: extra.source, offer: extra.offer });
}

export function trackDemoStart(mode: 'voice' | 'chat' | 'phone' | 'fallback_transcript') {
  trackEvent('demo_start', { mode });
}

/** Sample-call player events. `progress` carries the quarter milestone (25, 50 or 75) reached by continuous listening. */
export function trackSampleCall(action: 'play' | 'progress' | 'complete' | 'error', extra: { percent?: number } = {}) {
  if (action === 'play') trackEvent('sample_call_play');
  else if (action === 'progress') trackEvent('sample_call_progress', { percent: extra.percent ?? 0 });
  else if (action === 'complete') trackEvent('sample_call_complete');
  else trackEvent('sample_call_error');
}

const SCROLL_STEPS = [25, 50, 75, 100] as const;

/** Fires `home_scroll_depth` once per threshold (25/50/75/100 %) per page view. */
export function useScrollDepthTracking() {
  useEffect(() => {
    const fired = new Set<number>();
    let ticking = false;

    const check = () => {
      ticking = false;
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - window.innerHeight;
      if (scrollable <= 0) return;
      const pct = Math.min(100, Math.round((window.scrollY / scrollable) * 100));
      for (const step of SCROLL_STEPS) {
        if (pct >= step && !fired.has(step)) {
          fired.add(step);
          trackEvent('home_scroll_depth', { percent: step });
        }
      }
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(check);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
}
