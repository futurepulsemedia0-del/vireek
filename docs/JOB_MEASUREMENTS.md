# Job measurements: IAQ readings and thermal images

Evidence attached to a job, shown in the inspection report. Migration `20290312000101_job_measurements.sql`.

| Piece | File |
| --- | --- |
| Rules (validation, ΔT, units, report snapshot) — pure | `supabase/functions/_shared/inspection/measurements.ts` |
| Table, triggers, RLS, report column | `supabase/migrations/20290312000101_job_measurements.sql` |
| Client API | `src/lib/jobMeasurements.ts` |
| Job page panel | `src/components/jobs/JobMeasurementsPanel.tsx` |
| Report section (draft editing) | `src/components/inspection/ReportMeasurementsSection.tsx` |

## Data model
- `iaq_reading`: any of CO₂ ppm, CO ppm, PM2.5 / PM10 µg/m³, TVOC ppb, air temperature °C, relative humidity % (at least one).
- `thermal_image`: image + **emissivity (required)** + spot temperature (required) + optional reference / reflected / ambient temperature. `delta_t_c = spot − reference` is computed by the database; a client-sent value is discarded. All temperatures are stored in °C; the UI converts for display.
- Provenance on every row: `source` (`manual | instrument_ble | device_import | file_upload`), free-text `device_label`, `measured_at` (device clock, as reported), `recorded_at` (server clock), `captured_by` (from the session).
- Append-only. Fix a mistake with a new row (`supersedes_id`); reports use the newest. Each row is also sealed as an `evidence` / `measurement` entry in the job evidence chain (`chain_entry_id`). Sealing is fail-safe: if it fails the row is kept and shown as "not recorded in the evidence chain".

## Inspection report
`inspection_reports.measurements` is a snapshot compiled by the `inspection-reports` edge function at `create`; while the report is a draft, staff can pull in later measurements (`refresh_measurements`) and choose per item whether the customer sees it plus a caption (`update_measurements`). After publish it is locked like the rest of the report. The customer link gets values, time, source, device label, caption and a signed thumbnail URL; never storage paths, staff names or chain ids. The PDF prints the same items (thermal images join the photo section).

## What this does not do
- It does not say a reading is good or bad. Limits depend on the standard, jurisdiction and building: that is the inspector's judgement. The bounds in the code only reject impossible values (typos, unit mix-ups) and are **not** health limits.
- It names no instrument or SDK. `instrument_ble` only records that the app received the value from a Bluetooth instrument; add vendor profiles per `docs/BLUETOOTH_INSTRUMENTS.md` (no profile for IAQ or thermal devices exists yet).
- The image SHA-256 is computed on the device and not recomputed by the server. The database checks that the file exists at the content-addressed path and that its size matches. It cannot prove the device clock, the instrument or the emissivity setting was correct.
- Emissivity is recorded as entered. There is no material table and no automatic default.
- Thermal images can show the inside of a home. Staff review each item before the customer link is shared. `TODO(counsel)`: retention and consent wording for images of occupied homes.

## Operations
Deploy: migration → `supabase functions deploy inspection-reports inspection-report-public` → front-end. Tests: `npm run test:scripts:measurements`; `npx vitest run src/lib/jobMeasurements.test.ts`; `supabase test db` (file `job_measurements.test.sql`).
Rollback: see the comment at the bottom of the migration.
