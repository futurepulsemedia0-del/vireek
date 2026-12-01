import { legalRegionFromLocale, type LegalRegionInput } from './packLegal';

/** Visitor region HINT from the browser language tag (first entry only). Safe during prerender: returns {} when there is no navigator. */
export function legalRegionFromBrowser(): LegalRegionInput {
  if (typeof navigator === 'undefined') return {};
  const tag = Array.isArray(navigator.languages) && navigator.languages.length > 0 ? navigator.languages[0] : navigator.language;
  return legalRegionFromLocale(tag);
}
