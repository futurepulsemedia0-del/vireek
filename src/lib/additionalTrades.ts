/**
 * The 23 industries added on top of the original onboarding list. Pure data, no imports.
 *
 * These are selectable industries only: they have no curated price book or triage playbook, on purpose
 * (see docs/product/new-vertical-playbook.md: prices and safety content need a working owner of the trade).
 *
 * Keep in sync with:
 *  - supabase/functions/_shared/additionalTrades.ts (Deno mirror)
 *  - the 20290414000000_additional_trades.sql migration
 *  - src/pages/OnboardingPage.tsx INDUSTRY_OPTIONS (literal, parsed by the segmentation doc test)
 * additionalTrades.test.ts fails if any of them drift.
 */
export const ADDITIONAL_TRADES = [
  { value: 'septic', label: 'Septic & drain' },
  { value: 'tree_care', label: 'Tree care' },
  { value: 'property_maintenance', label: 'Property maintenance' },
  { value: 'water_treatment', label: 'Well water & water treatment' },
  { value: 'windows_glass', label: 'Windows & glass' },
  { value: 'security_alarm', label: 'Security & alarm' },
  { value: 'towing_roadside', label: 'Towing & roadside' },
  { value: 'remodeling', label: 'Remodeling & general contracting' },
  { value: 'snow_removal', label: 'Snow removal' },
  { value: 'fire_protection', label: 'Fire protection' },
  { value: 'chimney', label: 'Chimney services' },
  { value: 'insulation', label: 'Insulation & waterproofing' },
  { value: 'exterior_cleaning', label: 'Exterior cleaning' },
  { value: 'fencing_deck', label: 'Fencing & decks' },
  { value: 'junk_removal', label: 'Junk removal' },
  { value: 'moving', label: 'Moving' },
  { value: 'concrete_masonry', label: 'Concrete & masonry' },
  { value: 'siding', label: 'Siding' },
  { value: 'drywall_tile', label: 'Drywall & tile' },
  { value: 'paving', label: 'Paving' },
  { value: 'excavation', label: 'Excavation' },
  { value: 'irrigation', label: 'Irrigation' },
  { value: 'elevator', label: 'Elevator services' },
] as const;

export type AdditionalTradeSlug = (typeof ADDITIONAL_TRADES)[number]['value'];

const BASE_LABELS: Readonly<Record<string, string>> = {
  hvac: 'HVAC',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  roofing: 'Roofing',
  general_home_services: 'General home services',
  other: 'Home services',
};

/** Human wording for a stored industry value, safe to show or speak. Unknown free text is returned unchanged. */
export function industryLabel(value: string | null | undefined): string {
  const v = (value ?? '').trim();
  if (!v) return 'Home services';
  return ADDITIONAL_TRADES.find((t) => t.value === v)?.label ?? (Object.hasOwn(BASE_LABELS, v) ? BASE_LABELS[v] : v);
}
