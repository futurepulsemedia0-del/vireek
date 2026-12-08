/**
 * Aerial imagery (drone / satellite / aircraft) for Property Vision — pure client helpers.
 * Server counterpart (authoritative validation): supabase/functions/_shared/property-vision/aerial.ts.
 * Analysis only: there is no flight-control or camera-control code in this feature.
 * Provenance is declared by the uploader and is never shown as verified.
 */

export const AERIAL_FLAG_KEY = 'aerial_roof_analysis';

export type AerialSource = 'drone_own' | 'drone_vendor' | 'satellite' | 'manned_aircraft' | 'other';

export const AERIAL_SOURCE_OPTIONS: { value: AerialSource; label: string }[] = [
  { value: 'drone_own', label: 'Our own drone' },
  { value: 'drone_vendor', label: 'Drone service provider' },
  { value: 'satellite', label: 'Satellite' },
  { value: 'manned_aircraft', label: 'Aircraft survey' },
  { value: 'other', label: 'Other' },
];

export interface AerialDraft {
  source: AerialSource | '';
  /** YYYY-MM-DD */
  capturedOn: string;
  latitude: string;
  longitude: string;
}

/** What is sent to the edge function (`aerial` field). */
export interface AerialPayload {
  source: AerialSource;
  capturedOn: string;
  latitude: number | null;
  longitude: number | null;
}

export const EMPTY_AERIAL_DRAFT: AerialDraft = { source: '', capturedOn: '', latitude: '', longitude: '' };

const DAY_MS = 24 * 60 * 60 * 1000;

function realDateMs(ymd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? ms : null;
}

export type AerialValidation = { ok: true; value: AerialPayload } | { ok: false; error: string };

/** Mirrors the server rules so mistakes are caught before an upload. The server still re-validates everything. */
export function validateAerialDraft(draft: AerialDraft, nowMs: number): AerialValidation {
  if (!draft.source) return { ok: false, error: 'Choose where this aerial image came from.' };
  const ms = realDateMs(draft.capturedOn.trim());
  if (ms === null) return { ok: false, error: 'Enter the date the image was captured (YYYY-MM-DD).' };
  if (ms < Date.UTC(1990, 0, 1)) return { ok: false, error: 'That capture date is too far in the past.' };
  if (ms > nowMs + DAY_MS) return { ok: false, error: 'The capture date cannot be in the future.' };

  const latBlank = draft.latitude.trim() === '';
  const lngBlank = draft.longitude.trim() === '';
  if (latBlank !== lngBlank) return { ok: false, error: 'Enter both latitude and longitude, or leave both empty.' };

  let latitude: number | null = null;
  let longitude: number | null = null;
  if (!latBlank) {
    latitude = Number(draft.latitude.trim());
    longitude = Number(draft.longitude.trim());
    const bad = !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0);
    if (bad) return { ok: false, error: 'The GPS position is not valid.' };
    latitude = Math.round(latitude * 1e6) / 1e6;
    longitude = Math.round(longitude * 1e6) / 1e6;
  }
  return { ok: true, value: { source: draft.source, capturedOn: draft.capturedOn.trim(), latitude, longitude } };
}

/** Roof tag code -> readable label ("missing_or_displaced_shingles" -> "Missing or displaced shingles"). */
export function roofTagLabel(code: string): string {
  const s = code.replace(/_/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}
