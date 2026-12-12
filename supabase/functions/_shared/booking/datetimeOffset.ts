// Dependency-free helpers that tell an absolute timestamp ("…Z", "…+01:00") from a wall-clock one ("2026-12-10T14:00").
// Shared by the voice-security gate (which has no tenant context) and the booking tools (which do).

const TIME_PART = String.raw`[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?`;
const OFFSET_ISO_RE = new RegExp(String.raw`^\d{4}-\d{2}-\d{2}${TIME_PART}\s*(?:[zZ]|[+-]\d{2}(?::?\d{2})?)$`);
const LOCAL_ISO_RE = new RegExp(String.raw`^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$`);

/** Free-text hints that a non-ISO string already names its zone ("GMT", "UTC", "-0500"). Such strings keep Date.parse semantics. */
const FREE_TEXT_OFFSET_HINT_RE = /\b(?:GMT|UTC|UT)\b|\d\s?[zZ]$|[+-]\d{2}:?\d{2}\b/;

export interface WallClock { y: number; m: number; d: number; h: number; mi: number; s: number }

/** True only for an ISO-8601 date-time that carries its own UTC offset. */
export function hasExplicitOffset(raw: string): boolean {
  return OFFSET_ISO_RE.test(raw.trim());
}

/** ISO-8601 date-time WITHOUT an offset, split into fields. Returns null for anything else (including date-only). */
export function parseIsoWallClock(raw: string): WallClock | null {
  const m = LOCAL_ISO_RE.exec(raw.trim());
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), h: Number(m[4]), mi: Number(m[5]), s: m[6] ? Number(m[6]) : 0 };
}

export function looksZoned(raw: string): boolean {
  return hasExplicitOffset(raw) || FREE_TEXT_OFFSET_HINT_RE.test(raw);
}

/** A time of day is present ("14:00", "2pm"). A bare date must never silently become midnight. */
export function hasTimeOfDay(raw: string): boolean {
  return /\d{1,2}:\d{2}|\b\d{1,2}\s?(?:am|pm)\b/i.test(raw);
}
