// supabase/functions/_shared/inspection/measurements.ts
//
// Pure, deterministic rules for job measurements (indoor-air-quality readings and thermal
// images). No I/O, no clock reads (callers pass `now`), no device or vendor SDK. Shared by the
// dashboard client, the inspection-reports / inspection-report-public edge functions and the
// unit tests, so the browser and the server can never disagree.
//
// What this module does NOT do (on purpose):
//   * It does not judge a reading. There are no "good / bad" bands: acceptable limits depend on
//     the jurisdiction, the standard being applied and the building, and are a professional
//     decision. The bounds below only reject impossible values (typos, unit mix-ups).
//   * It does not claim a reading came from a specific instrument. `source` records HOW the number
//     entered Vireek; `device_label` is free text typed or reported by the app.

export type MeasurementType = "iaq_reading" | "thermal_image";
export type MeasurementSource = "manual" | "instrument_ble" | "device_import" | "file_upload";

export const MEASUREMENT_TYPES: readonly MeasurementType[] = ["iaq_reading", "thermal_image"];
export const MEASUREMENT_SOURCES: readonly MeasurementSource[] = ["manual", "instrument_ble", "device_import", "file_upload"];

export const SOURCE_LABEL: Record<MeasurementSource, string> = {
  manual: "Typed in by technician",
  instrument_ble: "Read from instrument (Bluetooth)",
  device_import: "Imported from a device export",
  file_upload: "Uploaded file",
};

export const TYPE_LABEL: Record<MeasurementType, string> = {
  iaq_reading: "Indoor air quality",
  thermal_image: "Thermal image",
};

// ---------------------------------------------------------------- IAQ fields

export type IaqKey = "co2_ppm" | "co_ppm" | "pm25_ugm3" | "pm10_ugm3" | "tvoc_ppb" | "air_temp_c" | "rel_humidity_pct";

export interface IaqFieldDef {
  key: IaqKey;
  label: string;
  unit: string;
  /** Plausibility bounds (reject impossible values) — NOT health or compliance limits. */
  min: number;
  max: number;
  decimals: number;
}

export const IAQ_FIELDS: readonly IaqFieldDef[] = [
  { key: "co2_ppm", label: "CO₂", unit: "ppm", min: 0, max: 100000, decimals: 0 },
  { key: "co_ppm", label: "CO", unit: "ppm", min: 0, max: 10000, decimals: 1 },
  { key: "pm25_ugm3", label: "PM2.5", unit: "µg/m³", min: 0, max: 10000, decimals: 1 },
  { key: "pm10_ugm3", label: "PM10", unit: "µg/m³", min: 0, max: 10000, decimals: 1 },
  { key: "tvoc_ppb", label: "TVOC", unit: "ppb", min: 0, max: 1000000, decimals: 0 },
  { key: "air_temp_c", label: "Air temperature", unit: "°C", min: -50, max: 100, decimals: 1 },
  { key: "rel_humidity_pct", label: "Relative humidity", unit: "%", min: 0, max: 100, decimals: 1 },
];

export const IAQ_KEYS: readonly IaqKey[] = IAQ_FIELDS.map((f) => f.key);

// ---------------------------------------------------------------- thermal bounds

export const EMISSIVITY_MIN = 0.01;
export const EMISSIVITY_MAX = 1;
export const THERMAL_TEMP_MIN_C = -80;
export const THERMAL_TEMP_MAX_C = 1500;
export const THERMAL_IMAGE_MAX_BYTES = 25 * 1024 * 1024;
export const THERMAL_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/heic"] as const;
export type ThermalImageMime = (typeof THERMAL_IMAGE_MIMES)[number];

export const MAX_REPORT_MEASUREMENTS = 60;
export const LOCATION_MAX = 120;
export const DEVICE_MAX = 120;
export const NOTE_MAX = 500;
/** A device clock more than this far in the future is rejected (clock skew allowance). */
export const FUTURE_SKEW_MS = 5 * 60 * 1000;
const EARLIEST_MEASURED_AT = Date.parse("2000-01-01T00:00:00Z");

// ---------------------------------------------------------------- small helpers

const SHA256_RE = /^[0-9a-f]{64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSha256Hex(v: unknown): v is string {
  return typeof v === "string" && SHA256_RE.test(v);
}

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export function clip(input: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  return String(input ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}

export function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}

/** Accepts finite numbers and numeric strings ("12.5", "12,5"); rejects blanks, NaN and Infinity. */
export function toFiniteNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(",", ".");
  if (s === "" || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function fahrenheitToCelsius(f: number): number {
  return ((f - 32) * 5) / 9;
}
export function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32;
}

export type TempUnit = "C" | "F";

/** Converts a user-entered temperature to °C, rounded to the 2 decimals the database stores. */
export function temperatureToCelsius(value: number, unit: TempUnit): number {
  return round(unit === "F" ? fahrenheitToCelsius(value) : value, 2);
}

/** ΔT = spot − reference, in °C (a temperature DIFFERENCE, so no offset). Null unless both are known. */
export function computeDeltaT(spotC: number | null | undefined, referenceC: number | null | undefined): number | null {
  if (spotC == null || referenceC == null) return null;
  if (!Number.isFinite(spotC) || !Number.isFinite(referenceC)) return null;
  return round(spotC - referenceC, 2);
}

/** A temperature difference in °F is ×9/5 (no +32). */
export function deltaTToFahrenheit(deltaC: number): number {
  return round((deltaC * 9) / 5, 2);
}

export function formatTemp(c: number | null | undefined, unit: TempUnit): string {
  if (c == null) return "—";
  return unit === "F" ? `${round(celsiusToFahrenheit(c), 1)} °F` : `${round(c, 1)} °C`;
}

export function formatDeltaT(deltaC: number | null | undefined, unit: TempUnit): string {
  if (deltaC == null) return "—";
  const v = unit === "F" ? deltaTToFahrenheit(deltaC) : deltaC;
  return `${v > 0 ? "+" : ""}${round(v, 1)} Δ°${unit}`;
}

export function ext(mime: string): "jpg" | "png" | "webp" | "heic" | null {
  switch (mime) {
    case "image/jpeg": return "jpg";
    case "image/png": return "png";
    case "image/webp": return "webp";
    case "image/heic": return "heic";
    default: return null;
  }
}

/** Content-addressed storage path inside the private `job-evidence-chain` bucket. */
export function thermalImagePath(ownerId: string, jobId: string, sha256: string, mime: string): string {
  const e = ext(mime);
  if (!isUuid(ownerId) || !isUuid(jobId) || !isSha256Hex(sha256) || !e) throw new Error("invalid_thermal_path_input");
  return `${ownerId}/${jobId}/thermal/${sha256}.${e}`;
}

// ---------------------------------------------------------------- input validation

export interface Provenance {
  source: MeasurementSource;
  device_label: string | null;
  /** ISO time on the device when the value was taken. */
  measured_at: string;
  location_label: string | null;
  note: string | null;
}

export type FieldErrors = Record<string, string>;
export type Validated<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

function validateProvenance(input: Record<string, unknown>, now: Date, errors: FieldErrors): Provenance | null {
  const source = input.source as MeasurementSource;
  if (!MEASUREMENT_SOURCES.includes(source)) errors.source = "Choose how this measurement was taken.";

  const device = clip(input.device_label, DEVICE_MAX) || null;
  if (source === "instrument_ble" && !device) errors.device_label = "Enter the instrument name.";
  if (source === "device_import" && !device) errors.device_label = "Enter the device the file came from.";

  const t = typeof input.measured_at === "string" ? Date.parse(input.measured_at) : NaN;
  if (!Number.isFinite(t)) errors.measured_at = "Enter when the measurement was taken.";
  else if (t < EARLIEST_MEASURED_AT) errors.measured_at = "That date is too far in the past.";
  else if (t > now.getTime() + FUTURE_SKEW_MS) errors.measured_at = "The measurement time can’t be in the future.";

  const location = clip(input.location_label, LOCATION_MAX) || null;
  const note = clip(input.note, NOTE_MAX) || null;
  if (Object.keys(errors).some((k) => ["source", "device_label", "measured_at"].includes(k))) return null;
  return { source, device_label: device, measured_at: new Date(t).toISOString(), location_label: location, note };
}

export interface IaqInput extends Provenance {
  values: Partial<Record<IaqKey, number>>;
}

/** Blank fields are skipped; at least one value is required. Values are expected in the units of IAQ_FIELDS. */
export function validateIaq(input: Record<string, unknown>, now: Date): Validated<IaqInput> {
  const errors: FieldErrors = {};
  const prov = validateProvenance(input, now, errors);
  const raw = (input.values ?? {}) as Record<string, unknown>;
  const values: Partial<Record<IaqKey, number>> = {};
  for (const f of IAQ_FIELDS) {
    const r = raw[f.key];
    if (r === undefined || r === null || (typeof r === "string" && r.trim() === "")) continue;
    const n = toFiniteNumber(r);
    if (n === null) errors[f.key] = `${f.label}: enter a number.`;
    else if (n < f.min || n > f.max) errors[f.key] = `${f.label}: must be between ${f.min} and ${f.max} ${f.unit}.`;
    else values[f.key] = round(n, f.decimals);
  }
  if (Object.keys(values).length === 0 && !Object.keys(errors).some((k) => IAQ_KEYS.includes(k as IaqKey))) {
    errors.values = "Enter at least one reading.";
  }
  if (Object.keys(errors).length > 0 || !prov) return { ok: false, errors };
  return { ok: true, value: { ...prov, values } };
}

export interface ThermalImageRef {
  sha256: string;
  mime: ThermalImageMime;
  bytes: number;
}

export interface ThermalInput extends Provenance {
  emissivity: number;
  spot_temp_c: number;
  reference_temp_c: number | null;
  reflected_temp_c: number | null;
  ambient_temp_c: number | null;
  delta_t_c: number | null;
  image: ThermalImageRef;
}

/**
 * Temperatures are accepted in `temp_unit` ("C" default) and returned in °C.
 * Emissivity is mandatory because an emissivity setting changes what the camera's temperature means;
 * the value is recorded as entered and never "defaulted" here.
 */
export function validateThermal(input: Record<string, unknown>, now: Date): Validated<ThermalInput> {
  const errors: FieldErrors = {};
  const prov = validateProvenance(input, now, errors);
  const unit: TempUnit = input.temp_unit === "F" ? "F" : "C";

  const eps = toFiniteNumber(input.emissivity);
  if (eps === null) errors.emissivity = "Enter the emissivity set on the camera (0.01–1.00).";
  else if (eps < EMISSIVITY_MIN || eps > EMISSIVITY_MAX) errors.emissivity = `Emissivity must be between ${EMISSIVITY_MIN} and ${EMISSIVITY_MAX}.`;

  const temp = (key: string, label: string, required: boolean): number | null => {
    const r = input[key];
    if (r === undefined || r === null || (typeof r === "string" && r.trim() === "")) {
      if (required) errors[key] = `${label}: enter a temperature.`;
      return null;
    }
    const n = toFiniteNumber(r);
    if (n === null) { errors[key] = `${label}: enter a number.`; return null; }
    const c = temperatureToCelsius(n, unit);
    if (c < THERMAL_TEMP_MIN_C || c > THERMAL_TEMP_MAX_C) { errors[key] = `${label}: outside ${THERMAL_TEMP_MIN_C}…${THERMAL_TEMP_MAX_C} °C.`; return null; }
    return c;
  };
  const spot = temp("spot_temp", "Spot temperature", true);
  const reference = temp("reference_temp", "Reference temperature", false);
  const reflected = temp("reflected_temp", "Reflected temperature", false);
  const ambient = temp("ambient_temp", "Ambient temperature", false);

  const img = (input.image ?? {}) as Record<string, unknown>;
  const mime = img.mime as ThermalImageMime;
  const bytes = toFiniteNumber(img.bytes);
  if (!isSha256Hex(img.sha256)) errors.image = "The image fingerprint is missing. Choose the file again.";
  else if (!THERMAL_IMAGE_MIMES.includes(mime)) errors.image = "Use a JPEG, PNG, WebP or HEIC image.";
  else if (bytes === null || !Number.isInteger(bytes) || bytes <= 0) errors.image = "The image file is empty.";
  else if (bytes > THERMAL_IMAGE_MAX_BYTES) errors.image = "The image is larger than 25 MB.";

  if (Object.keys(errors).length > 0 || !prov || eps === null || spot === null) return { ok: false, errors };
  return {
    ok: true,
    value: {
      ...prov,
      emissivity: round(eps, 3),
      spot_temp_c: spot,
      reference_temp_c: reference,
      reflected_temp_c: reflected,
      ambient_temp_c: ambient,
      delta_t_c: computeDeltaT(spot, reference),
      image: { sha256: img.sha256 as string, mime, bytes: bytes as number },
    },
  };
}

// ---------------------------------------------------------------- report snapshot

/** One row of `job_measurements` as the edge function reads it (service role, snake_case). */
export interface MeasurementRow {
  id: string;
  measurement_type: MeasurementType;
  measured_at: string;
  recorded_at: string;
  location_label: string | null;
  note: string | null;
  source: MeasurementSource;
  device_label: string | null;
  captured_by_name: string | null;
  chain_entry_id: string | null;
  supersedes_id: string | null;
  co2_ppm: number | null;
  co_ppm: number | null;
  pm25_ugm3: number | null;
  pm10_ugm3: number | null;
  tvoc_ppb: number | null;
  air_temp_c: number | null;
  rel_humidity_pct: number | null;
  emissivity: number | null;
  reflected_temp_c: number | null;
  ambient_temp_c: number | null;
  spot_temp_c: number | null;
  reference_temp_c: number | null;
  delta_t_c: number | null;
  image_path: string | null;
  image_sha256: string | null;
  image_mime: string | null;
  image_bytes: number | null;
}

export const MEASUREMENT_IMAGE_BUCKET = "job-evidence-chain" as const;

/** Frozen copy of a measurement inside an inspection report (what the customer sees is what we keep). */
export interface ReportMeasurement {
  id: string;
  type: MeasurementType;
  measured_at: string;
  recorded_at: string;
  location_label: string | null;
  source: MeasurementSource;
  device_label: string | null;
  captured_by_name: string | null;
  /** Sealed entry in the job evidence chain, if sealing succeeded when it was recorded. */
  chain_entry_id: string | null;
  iaq: Partial<Record<IaqKey, number>> | null;
  thermal: {
    emissivity: number;
    spot_temp_c: number | null;
    reference_temp_c: number | null;
    reflected_temp_c: number | null;
    ambient_temp_c: number | null;
    delta_t_c: number | null;
  } | null;
  image: { path: string; sha256: string; mime: string; bytes: number } | null;
  /** Staff caption written in the report (starts as the technician's note). */
  note: string;
  include: boolean;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v); // PostgREST returns numeric columns as numbers or strings
  return Number.isFinite(n) ? n : null;
}

export function toReportMeasurement(row: MeasurementRow): ReportMeasurement | null {
  if (row.measurement_type === "iaq_reading") {
    const iaq: Partial<Record<IaqKey, number>> = {};
    for (const k of IAQ_KEYS) {
      const n = num(row[k]);
      if (n !== null) iaq[k] = n;
    }
    if (Object.keys(iaq).length === 0) return null;
    return base(row, { iaq, thermal: null, image: null });
  }
  if (row.measurement_type === "thermal_image") {
    const eps = num(row.emissivity);
    if (eps === null || !row.image_path || !isSha256Hex(row.image_sha256)) return null;
    return base(row, {
      iaq: null,
      thermal: {
        emissivity: eps,
        spot_temp_c: num(row.spot_temp_c),
        reference_temp_c: num(row.reference_temp_c),
        reflected_temp_c: num(row.reflected_temp_c),
        ambient_temp_c: num(row.ambient_temp_c),
        delta_t_c: num(row.delta_t_c),
      },
      image: { path: row.image_path, sha256: row.image_sha256, mime: row.image_mime ?? "", bytes: num(row.image_bytes) ?? 0 },
    });
  }
  return null;
}

function base(row: MeasurementRow, extra: Pick<ReportMeasurement, "iaq" | "thermal" | "image">): ReportMeasurement {
  return {
    id: row.id,
    type: row.measurement_type,
    measured_at: row.measured_at,
    recorded_at: row.recorded_at,
    location_label: row.location_label,
    source: row.source,
    device_label: row.device_label,
    captured_by_name: row.captured_by_name,
    chain_entry_id: row.chain_entry_id,
    note: clip(row.note, NOTE_MAX),
    include: true,
    ...extra,
  };
}

/**
 * Builds the report snapshot from the job's measurement rows.
 * - Superseded rows (corrected later) are dropped; the correction is what the report shows.
 * - Oldest first, capped at MAX_REPORT_MEASUREMENTS.
 * - `previous` carries the staff's include/caption choices across a refresh.
 */
export function buildMeasurementSnapshot(rows: MeasurementRow[], previous: ReportMeasurement[] = []): ReportMeasurement[] {
  const superseded = new Set(rows.map((r) => r.supersedes_id).filter((v): v is string => !!v));
  const prev = new Map(previous.map((p) => [p.id, p]));
  return rows
    .filter((r) => !superseded.has(r.id))
    .slice()
    .sort((a, b) => Date.parse(a.measured_at) - Date.parse(b.measured_at) || a.id.localeCompare(b.id))
    .map(toReportMeasurement)
    .filter((m): m is ReportMeasurement => m !== null)
    .slice(0, MAX_REPORT_MEASUREMENTS)
    .map((m) => {
      const p = prev.get(m.id);
      return p ? { ...m, include: p.include, note: p.note } : m;
    });
}

/** Applies staff edits (include / caption). Unknown ids are ignored; nothing else can change. */
export function mergeMeasurementEdits(existing: ReportMeasurement[], edits: unknown): ReportMeasurement[] {
  if (!Array.isArray(edits)) return existing;
  const byId = new Map<string, { include?: unknown; note?: unknown }>();
  for (const e of edits as { id?: unknown; include?: unknown; note?: unknown }[]) {
    if (e && isUuid(e.id)) byId.set(e.id, e);
  }
  return existing.map((m) => {
    const e = byId.get(m.id);
    if (!e) return m;
    return {
      ...m,
      include: e.include === undefined ? m.include : e.include === true,
      note: e.note === undefined ? m.note : clip(e.note, NOTE_MAX),
    };
  });
}

/** What the customer link may see: no storage path, no staff name, no chain id. */
export interface PublicMeasurement {
  type: MeasurementType;
  measured_at: string;
  location_label: string | null;
  source: MeasurementSource;
  device_label: string | null;
  iaq: ReportMeasurement["iaq"];
  thermal: ReportMeasurement["thermal"];
  image_sha256: string | null;
  note: string;
}

export function toPublicMeasurement(m: ReportMeasurement): PublicMeasurement {
  return {
    type: m.type,
    measured_at: m.measured_at,
    location_label: m.location_label,
    source: m.source,
    device_label: m.device_label,
    iaq: m.iaq,
    thermal: m.thermal,
    image_sha256: m.image?.sha256 ?? null,
    note: m.note,
  };
}

/** Defensive read of the jsonb column (older reports have `[]`, or the value may be malformed). */
export function readReportMeasurements(value: unknown): ReportMeasurement[] {
  if (!Array.isArray(value)) return [];
  return value.filter((m): m is ReportMeasurement => !!m && typeof m === "object" && isUuid((m as ReportMeasurement).id) && MEASUREMENT_TYPES.includes((m as ReportMeasurement).type));
}

export function formatIaqValue(key: IaqKey, value: number): string {
  const f = IAQ_FIELDS.find((x) => x.key === key);
  return f ? `${round(value, f.decimals)} ${f.unit}` : String(value);
}

/** One-line description used in the evidence chain entry and the PDF. */
export function describeMeasurement(m: Pick<ReportMeasurement, "type" | "iaq" | "thermal">, unit: TempUnit = "C"): string {
  if (m.type === "iaq_reading" && m.iaq) {
    return IAQ_FIELDS.filter((f) => m.iaq?.[f.key] !== undefined)
      .map((f) => `${f.label} ${f.key === "air_temp_c" ? formatTemp(m.iaq?.[f.key], unit) : formatIaqValue(f.key, m.iaq?.[f.key] as number)}`)
      .join(" · ");
  }
  if (m.type === "thermal_image" && m.thermal) {
    const t = m.thermal;
    return [`ε ${t.emissivity}`, `spot ${formatTemp(t.spot_temp_c, unit)}`, t.reference_temp_c != null ? `ref ${formatTemp(t.reference_temp_c, unit)}` : null, t.delta_t_c != null ? `ΔT ${formatDeltaT(t.delta_t_c, unit)}` : null]
      .filter(Boolean)
      .join(" · ");
  }
  return "";
}
