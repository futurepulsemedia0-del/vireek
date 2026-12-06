// Client API for job measurements (IAQ readings + thermal images).
// Schema: supabase/migrations/20290312000101_job_measurements.sql. Pure rules (validation, ΔT,
// units) live in the shared module so the browser and the server can never disagree.
//
// The database re-checks everything that matters (shape, ranges, tenant, image path/size) and
// derives ΔT itself; this file only validates early for a good error message.

import { supabase } from '@/lib/supabase';
import { getAccountOwnerId } from '@/lib/jobEvidenceChain';
import { sha256Hex } from '@/lib/photoProvenance';
import {
  IAQ_FIELDS,
  THERMAL_IMAGE_MIMES,
  THERMAL_IMAGE_MAX_BYTES,
  MEASUREMENT_IMAGE_BUCKET,
  thermalImagePath,
  validateIaq,
  validateThermal,
  type FieldErrors,
  type MeasurementRow,
  type ThermalImageMime,
} from '../../supabase/functions/_shared/inspection/measurements';

export * from '../../supabase/functions/_shared/inspection/measurements';

export class MeasurementInputError extends Error {
  readonly errors: FieldErrors;
  constructor(errors: FieldErrors) {
    super(Object.values(errors)[0] ?? 'Check the highlighted fields.');
    this.name = 'MeasurementInputError';
    this.errors = errors;
  }
}

/** Current (non-superseded) measurements for a job, oldest first. RLS limits this to the caller's account. */
export async function listJobMeasurements(jobId: string): Promise<MeasurementRow[]> {
  const { data, error } = await supabase
    .from('job_measurements_current')
    .select('*')
    .eq('job_id', jobId)
    .order('measured_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as MeasurementRow[];
}

function friendly(error: { message?: string; code?: string }): Error {
  const m = /JOB_MEASUREMENT_[A-Z]+:\s*(.+)$/.exec(error.message ?? '');
  if (m) return new Error(m[1]);
  if (error.code === '42501') return new Error('You don’t have permission to add measurements to this job.');
  if (error.code === '23505') return new Error('This measurement was already corrected.');
  return new Error('Could not save the measurement. Please try again.');
}

export interface NewIaqInput {
  jobId: string;
  source: string;
  device_label?: string;
  measured_at: string;
  location_label?: string;
  note?: string;
  /** Raw field values in the units of IAQ_FIELDS (blank = not measured). */
  values: Record<string, string | number | null | undefined>;
  supersedesId?: string | null;
}

export async function addIaqReading(input: NewIaqInput): Promise<MeasurementRow> {
  const v = validateIaq({ ...input }, new Date());
  if (!v.ok) throw new MeasurementInputError(v.errors);
  const row: Record<string, unknown> = {
    job_id: input.jobId,
    measurement_type: 'iaq_reading',
    measured_at: v.value.measured_at,
    source: v.value.source,
    device_label: v.value.device_label,
    location_label: v.value.location_label,
    note: v.value.note,
    supersedes_id: input.supersedesId ?? null,
  };
  for (const f of IAQ_FIELDS) row[f.key] = v.value.values[f.key] ?? null;
  const { data, error } = await supabase.from('job_measurements').insert(row).select('*').single();
  if (error) throw friendly(error);
  return data as MeasurementRow;
}

export interface NewThermalInput {
  jobId: string;
  file: File;
  source: string;
  device_label?: string;
  measured_at: string;
  location_label?: string;
  note?: string;
  emissivity: string | number;
  spot_temp: string | number;
  reference_temp?: string | number;
  reflected_temp?: string | number;
  ambient_temp?: string | number;
  temp_unit: 'C' | 'F';
  supersedesId?: string | null;
}

/** Fingerprints the file, uploads it to its content-addressed path, then records the measurement. */
export async function addThermalImage(input: NewThermalInput): Promise<MeasurementRow> {
  const { file } = input;
  if (!THERMAL_IMAGE_MIMES.includes(file.type as ThermalImageMime)) throw new MeasurementInputError({ image: 'Use a JPEG, PNG, WebP or HEIC image.' });
  if (file.size === 0 || file.size > THERMAL_IMAGE_MAX_BYTES) throw new MeasurementInputError({ image: 'The image must be between 1 byte and 25 MB.' });

  const sha256 = await sha256Hex(file);
  const v = validateThermal({ ...input, image: { sha256, mime: file.type, bytes: file.size } }, new Date());
  if (!v.ok) throw new MeasurementInputError(v.errors);

  const ownerId = await getAccountOwnerId();
  const path = thermalImagePath(ownerId, input.jobId, sha256, file.type);
  const { error: uploadError } = await supabase.storage.from(MEASUREMENT_IMAGE_BUCKET).upload(path, file, { upsert: false, contentType: file.type });
  // Content-addressed: "already exists" means these exact bytes are already stored — safe to continue.
  if (uploadError && !/already exists|duplicate/i.test(uploadError.message)) throw new Error('Could not upload the image. Please try again.');

  const t = v.value;
  const { data, error } = await supabase
    .from('job_measurements')
    .insert({
      job_id: input.jobId,
      measurement_type: 'thermal_image',
      measured_at: t.measured_at,
      source: t.source,
      device_label: t.device_label,
      location_label: t.location_label,
      note: t.note,
      emissivity: t.emissivity,
      spot_temp_c: t.spot_temp_c,
      reference_temp_c: t.reference_temp_c,
      reflected_temp_c: t.reflected_temp_c,
      ambient_temp_c: t.ambient_temp_c,
      image_path: path,
      image_sha256: t.image.sha256,
      image_mime: t.image.mime,
      image_bytes: t.image.bytes,
      supersedes_id: input.supersedesId ?? null,
    })
    .select('*')
    .single();
  if (error) throw friendly(error);
  return data as MeasurementRow;
}

/** Short-lived signed URL for a thermal image (RLS on storage limits this to the caller's account folder). */
export async function getThermalImageUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from(MEASUREMENT_IMAGE_BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
