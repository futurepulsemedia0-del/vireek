// Run: node --experimental-strip-types --no-warnings --test supabase/functions/_shared/inspection/measurements.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildMeasurementSnapshot,
  computeDeltaT,
  deltaTToFahrenheit,
  describeMeasurement,
  formatDeltaT,
  mergeMeasurementEdits,
  readReportMeasurements,
  temperatureToCelsius,
  thermalImagePath,
  toPublicMeasurement,
  toReportMeasurement,
  validateIaq,
  validateThermal,
  type MeasurementRow,
} from "./measurements.ts";

const NOW = new Date("2027-03-10T12:00:00Z");
const OWNER = "11111111-1111-4111-8111-111111111111";
const JOB = "22222222-2222-4222-8222-222222222222";
const SHA = "a".repeat(64);
const prov = { source: "manual", measured_at: "2027-03-10T11:30:00Z" };

function row(over: Partial<MeasurementRow> = {}): MeasurementRow {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    measurement_type: "iaq_reading",
    measured_at: "2027-03-10T11:30:00Z",
    recorded_at: "2027-03-10T11:31:00Z",
    location_label: "Living room",
    note: null,
    source: "manual",
    device_label: null,
    captured_by_name: "Sam",
    chain_entry_id: null,
    supersedes_id: null,
    co2_ppm: 800, co_ppm: null, pm25_ugm3: null, pm10_ugm3: null, tvoc_ppb: null, air_temp_c: null, rel_humidity_pct: null,
    emissivity: null, reflected_temp_c: null, ambient_temp_c: null, spot_temp_c: null, reference_temp_c: null, delta_t_c: null,
    image_path: null, image_sha256: null, image_mime: null, image_bytes: null,
    ...over,
  };
}

const thermalRow = (over: Partial<MeasurementRow> = {}) =>
  row({
    id: "44444444-4444-4444-8444-444444444444",
    measurement_type: "thermal_image",
    co2_ppm: null,
    emissivity: 0.95,
    spot_temp_c: 30,
    reference_temp_c: 21.5,
    delta_t_c: 8.5,
    image_path: `${OWNER}/${JOB}/thermal/${SHA}.jpg`,
    image_sha256: SHA,
    image_mime: "image/jpeg",
    image_bytes: 1000,
    ...over,
  });

test("ΔT is spot − reference, rounded, null when either is missing", () => {
  assert.equal(computeDeltaT(30, 21.5), 8.5);
  assert.equal(computeDeltaT(20, 25.25), -5.25);
  assert.equal(computeDeltaT(30, null), null);
  assert.equal(computeDeltaT(undefined, 5), null);
  assert.equal(computeDeltaT(Number.NaN, 5), null);
});

test("temperature differences convert without the +32 offset; absolute temperatures with it", () => {
  assert.equal(deltaTToFahrenheit(10), 18);
  assert.equal(temperatureToCelsius(212, "F"), 100);
  assert.equal(temperatureToCelsius(-40, "F"), -40);
  assert.equal(formatDeltaT(10, "F"), "+18 Δ°F");
  assert.equal(formatDeltaT(-2.5, "C"), "-2.5 Δ°C");
});

test("IAQ: accepts partial readings, rounds, skips blanks", () => {
  const r = validateIaq({ ...prov, values: { co2_ppm: "812.4", rel_humidity_pct: "45,26", pm25_ugm3: "" } }, NOW);
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.value.values, { co2_ppm: 812, rel_humidity_pct: 45.3 });
});

test("IAQ: needs at least one value, rejects impossible values and non-numbers", () => {
  const none = validateIaq({ ...prov, values: {} }, NOW);
  assert.equal(none.ok, false);
  if (!none.ok) assert.ok(none.errors.values);
  const bad = validateIaq({ ...prov, values: { rel_humidity_pct: 140, co2_ppm: "abc", co_ppm: -1 } }, NOW);
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.deepEqual(Object.keys(bad.errors).sort(), ["co2_ppm", "co_ppm", "rel_humidity_pct"]);
});

test("provenance: source, instrument name, and time are enforced", () => {
  assert.equal(validateIaq({ source: "bogus", measured_at: prov.measured_at, values: { co2_ppm: 500 } }, NOW).ok, false);
  const ble = validateIaq({ source: "instrument_ble", measured_at: prov.measured_at, values: { co2_ppm: 500 } }, NOW);
  assert.equal(ble.ok, false);
  if (!ble.ok) assert.ok(ble.errors.device_label);
  const future = validateIaq({ source: "manual", measured_at: "2027-03-10T12:10:00Z", values: { co2_ppm: 500 } }, NOW);
  assert.equal(future.ok, false);
  const skewOk = validateIaq({ source: "manual", measured_at: "2027-03-10T12:04:00Z", values: { co2_ppm: 500 } }, NOW);
  assert.equal(skewOk.ok, true);
  assert.equal(validateIaq({ source: "manual", measured_at: "1999-12-31T00:00:00Z", values: { co2_ppm: 500 } }, NOW).ok, false);
  assert.equal(validateIaq({ source: "manual", measured_at: "not a date", values: { co2_ppm: 500 } }, NOW).ok, false);
});

const thermalIn = (over: Record<string, unknown> = {}) => ({
  ...prov,
  emissivity: "0.95",
  spot_temp: "86",
  reference_temp: "70.7",
  temp_unit: "F",
  image: { sha256: SHA, mime: "image/jpeg", bytes: 2048 },
  ...over,
});

test("thermal: converts °F input to °C, computes ΔT, keeps emissivity as entered", () => {
  const r = validateThermal(thermalIn(), NOW);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.spot_temp_c, 30);
    assert.equal(r.value.reference_temp_c, 21.5);
    assert.equal(r.value.delta_t_c, 8.5);
    assert.equal(r.value.emissivity, 0.95);
  }
});

test("thermal: emissivity, spot temperature and image are mandatory; bounds enforced", () => {
  for (const [over, key] of [
    [{ emissivity: "" }, "emissivity"],
    [{ emissivity: "0" }, "emissivity"],
    [{ emissivity: "1.2" }, "emissivity"],
    [{ spot_temp: "" }, "spot_temp"],
    [{ spot_temp: "5000", temp_unit: "C" }, "spot_temp"],
    [{ image: { sha256: "xyz", mime: "image/jpeg", bytes: 10 } }, "image"],
    [{ image: { sha256: SHA, mime: "application/pdf", bytes: 10 } }, "image"],
    [{ image: { sha256: SHA, mime: "image/png", bytes: 0 } }, "image"],
    [{ image: { sha256: SHA, mime: "image/png", bytes: 26 * 1024 * 1024 } }, "image"],
  ] as [Record<string, unknown>, string][]) {
    const r = validateThermal(thermalIn(over), NOW);
    assert.equal(r.ok, false, key);
    if (!r.ok) assert.ok(r.errors[key], key);
  }
});

test("thermal: reference temperature is optional (ΔT stays null)", () => {
  const r = validateThermal(thermalIn({ reference_temp: "" }), NOW);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.delta_t_c, null);
});

test("thermal image path is content-addressed and rejects malformed input", () => {
  assert.equal(thermalImagePath(OWNER, JOB, SHA, "image/png"), `${OWNER}/${JOB}/thermal/${SHA}.png`);
  assert.throws(() => thermalImagePath(OWNER, "../x", SHA, "image/png"));
  assert.throws(() => thermalImagePath(OWNER, JOB, "short", "image/png"));
  assert.throws(() => thermalImagePath(OWNER, JOB, SHA, "image/gif"));
});

test("snapshot: drops superseded rows, sorts oldest-first, skips malformed rows", () => {
  const a = row({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", measured_at: "2027-03-10T10:00:00Z" });
  const corrected = row({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", measured_at: "2027-03-10T10:05:00Z", supersedes_id: a.id, co2_ppm: 900 });
  const t = thermalRow({ measured_at: "2027-03-10T09:00:00Z" });
  const broken = row({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", co2_ppm: null });
  const snap = buildMeasurementSnapshot([a, corrected, t, broken]);
  assert.deepEqual(snap.map((m) => m.id), [t.id, corrected.id]);
  assert.equal(snap[1].iaq?.co2_ppm, 900);
});

test("snapshot refresh keeps staff include/caption choices; edits ignore unknown ids and other fields", () => {
  const r = row();
  const first = buildMeasurementSnapshot([r]);
  const edited = mergeMeasurementEdits(first, [
    { id: r.id, include: false, note: "  Kitchen window closed  ", co2_ppm: 1 },
    { id: "99999999-9999-4999-8999-999999999999", include: false },
  ]);
  assert.equal(edited[0].include, false);
  assert.equal(edited[0].note, "Kitchen window closed");
  assert.equal(edited[0].iaq?.co2_ppm, 800);
  const refreshed = buildMeasurementSnapshot([r, thermalRow()], edited);
  assert.equal(refreshed.find((m) => m.id === r.id)?.include, false);
  assert.equal(refreshed.find((m) => m.type === "thermal_image")?.include, true);
  assert.equal(mergeMeasurementEdits(first, "nope"), first);
});

test("public view hides storage path, staff name and chain id but keeps the file fingerprint", () => {
  const m = toReportMeasurement(thermalRow({ chain_entry_id: "55555555-5555-4555-8555-555555555555" }));
  assert.ok(m);
  const pub = toPublicMeasurement(m);
  const text = JSON.stringify(pub);
  assert.equal(text.includes(OWNER), false);
  assert.equal(text.includes("Sam"), false);
  assert.equal(text.includes("55555555"), false);
  assert.equal(pub.image_sha256, SHA);
});

test("readReportMeasurements tolerates old reports and malformed jsonb", () => {
  assert.deepEqual(readReportMeasurements([]), []);
  assert.deepEqual(readReportMeasurements(null), []);
  assert.deepEqual(readReportMeasurements([{ id: "nope" }, 5, null]), []);
});

test("describeMeasurement renders both types without inventing values", () => {
  const iaq = toReportMeasurement(row({ co2_ppm: 800, air_temp_c: 21 }));
  assert.equal(describeMeasurement(iaq!, "C"), "CO₂ 800 ppm · Air temperature 21 °C");
  const th = toReportMeasurement(thermalRow({ reference_temp_c: null, delta_t_c: null }));
  assert.equal(describeMeasurement(th!, "C"), "ε 0.95 · spot 30 °C");
});
