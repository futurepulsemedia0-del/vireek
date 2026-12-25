import { useEffect } from 'react';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import type { LanguageCode } from '@/lib/i18n';
import { BRAND, ogUrlFor } from '@/lib/brand/brandConfig';
import { parseEnabledHosts } from '@/lib/hosts';
import { isLegalPath, legalUrl } from '@/lib/legalRoutes';

/** Legal pages declare apex canonicals; move them when the legal host is enabled for this build. */
export function resolveCanonical(canonical: string, enabledRaw: string | undefined): string {
  if (!parseEnabledHosts(enabledRaw).has('legal') || !canonical.startsWith(`${BRAND.siteUrl}/`)) return canonical;
  const path = canonical.slice(BRAND.siteUrl.length);
  return isLegalPath(path) ? legalUrl(path) : canonical;
}
import { currentTrustMode } from '@/lib/trustHost';
import { rewriteTrustUrls } from '@/lib/trustRoutes';
import { currentCareersMode } from '@/lib/careersHost';
import { rewriteCareersUrls } from '@/lib/careersRoutes';
import { currentIntegrationsMode } from '@/lib/integrationHost';
import { rewriteIntegrationUrls } from '@/lib/integrationRoutes';
import { platformCanonical } from '@/lib/platformHost';
import { partnersCanonical } from '@/lib/partnersRoutes';

const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

export interface SEOConfig {
  title: string;
  description: string;
  /** Canonical URL for this page (without trailing slash). */
  canonical: string;
  /** og:type — defaults to "website". */
    type?: string;
  /** One or more schema.org objects to inject as <script type="application/ld+json">. */
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

const SITE_NAME = BRAND.name;

/**
 * Open Graph locale codes for each of the 9 UI languages Vireek supports.
 * og:locale tells crawlers, social platforms, and link-preview bots which
 * language the current render is in; og:locale:alternate advertises that
 * the same URL is also available in the other supported languages. This
 * matters even though language-switching is client-side (no separate
 * URL per locale) — without it, every share/crawl defaults to en_US.
 */
const OG_LOCALE_MAP: Record<LanguageCode, string> = {
  en: 'en_US',
  es: 'es_ES',
  zh: 'zh_CN',
  hi: 'hi_IN',
  fr: 'fr_FR',
  de: 'de_DE',
  ar: 'ar_AR',
  fa: 'fa_IR',
  ja: 'ja_JP',
};

function upsertMeta(selector: string, attr: 'name' | 'property', key: string, content: string): () => void {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  const previous = el.getAttribute('content');
  el.setAttribute('content', content);
  return () => {
    if (previous === null) el?.remove();
    else el?.setAttribute('content', previous);
  };
}

function upsertLink(rel: string, href: string): () => void {
  let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  const previous = el.getAttribute('href');
  el.setAttribute('href', href);
  return () => {
    if (previous === null) el?.remove();
    else el?.setAttribute('href', previous);
  };
}

let prerenderedHeadCleared = false;
/** Prerendered hreflang/og-alternate/JSON-LD tags are replaced by the live ones exactly once. */
function clearPrerenderedHead() {
  if (prerenderedHeadCleared) return;
  prerenderedHeadCleared = true;
  document.head.querySelectorAll('[data-ssg]').forEach((el) => el.remove());
}
/** Page-specific SEO metadata for the SPA. Restores previous values on unmount. */
export function useSEO({ title, description, canonical: declared, type = 'website', jsonLd }: SEOConfig) {
  const canonical = resolveCanonical(declared, import.meta.env.VITE_ENABLED_HOSTS as string | undefined);
  const { language } = useAccessibility();

  useEffect(() => {
    const previousTitle = document.title;
    clearPrerenderedHead();
    const currentLocale = OG_LOCALE_MAP[language] ?? 'en_US';
    const ogImage = ogUrlFor(canonical);
    // On trust.vireek.com the canonical, og:url and JSON-LD point at the clean URL. The OG image stays on the apex.
    const onTrust = currentTrustMode() === 'on-trust';
    const onCareers = currentCareersMode() === 'on-careers';
    const onCatalog = currentIntegrationsMode() === 'on-host';
    const publicUrl = (value: string) => {
      if (onTrust) return rewriteTrustUrls(value);
      if (onCareers) return rewriteCareersUrls(value);
      return onCatalog ? rewriteIntegrationUrls(value) : value;
    };
    const pageUrl = partnersCanonical(platformCanonical(canonical, ENABLED_HOSTS), ENABLED_HOSTS);
    document.title = title;

    const cleanups = [
      upsertMeta('meta[name="description"]', 'name', 'description', description),
      upsertMeta('meta[name="robots"]', 'name', 'robots', 'index, follow'),
      upsertLink('canonical', publicUrl(pageUrl)),
      upsertMeta('meta[property="og:title"]', 'property', 'og:title', title),
      upsertMeta('meta[property="og:description"]', 'property', 'og:description', description),
      upsertMeta('meta[property="og:type"]', 'property', 'og:type', type),
      upsertMeta('meta[property="og:url"]', 'property', 'og:url', publicUrl(pageUrl)),
      upsertMeta('meta[property="og:site_name"]', 'property', 'og:site_name', SITE_NAME),
      upsertMeta('meta[property="og:image"]', 'property', 'og:image', ogImage),
      upsertMeta('meta[property="og:image:width"]', 'property', 'og:image:width', '1200'),
      upsertMeta('meta[property="og:image:height"]', 'property', 'og:image:height', '630'),
      upsertMeta('meta[property="og:image:alt"]', 'property', 'og:image:alt', title),
      upsertMeta('meta[property="og:locale"]', 'property', 'og:locale', currentLocale),
      upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image'),
      upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title),
      upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description),
      upsertMeta('meta[name="twitter:image"]', 'name', 'twitter:image', ogImage),
    ];

    // og:locale:alternate needs one <meta> tag PER other language, so it
    // can't reuse upsertMeta (which assumes one tag per property). Create
    // them directly and remove them on cleanup/re-run.
    const alternateEls = (Object.values(OG_LOCALE_MAP) as string[])
      .filter((loc) => loc !== currentLocale)
      .map((loc) => {
        const el = document.createElement('meta');
        el.setAttribute('property', 'og:locale:alternate');
        el.setAttribute('content', loc);
        document.head.appendChild(el);
        return el;
      });

    const jsonLdEls = (jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : []).map((schema) => {
    // hreflang is intentionally NOT emitted: language switching is client-side on one URL, so it gives no SEO benefit.
    // Emit real, reciprocal hreflang only once locale URLs exist (docs/i18n/decision-report.md, section 7).
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.text = partnersCanonical(publicUrl(JSON.stringify(schema)), ENABLED_HOSTS);
      document.head.appendChild(script);
      return script;
    });
    [...alternateEls, ...jsonLdEls].forEach((el) => el.setAttribute('data-seo-managed', '1'));
    return () => {
      document.title = previousTitle;
      cleanups.forEach((fn) => fn());
      alternateEls.forEach((el) => el.remove());
      jsonLdEls.forEach((el) => el.remove());
    };
  }, [title, description, canonical, type, language, jsonLd]);
}
