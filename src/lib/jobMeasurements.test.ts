import { describe, expect, it, vi } from 'vitest';

const insert = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ insert }), storage: { from: () => ({ upload: vi.fn() }) } } }));
vi.mock('@/lib/jobEvidenceChain', () => ({ getAccountOwnerId: async () => '11111111-1111-4111-8111-111111111111' }));

import { MeasurementInputError, addIaqReading, addThermalImage } from '@/lib/jobMeasurements';
import { pdfSafe } from '@/lib/inspectionReportPdf';

const JOB = '22222222-2222-4222-8222-222222222222';
const when = () => new Date(Date.now() - 60_000).toISOString();

describe('addIaqReading', () => {
  it('rejects an empty reading before touching the database', async () => {
    await expect(addIaqReading({ jobId: JOB, source: 'manual', measured_at: when(), values: {} })).rejects.toBeInstanceOf(MeasurementInputError);
    expect(insert).not.toHaveBeenCalled();
  });
  it('rejects impossible values with a field error', async () => {
    const err = await addIaqReading({ jobId: JOB, source: 'manual', measured_at: when(), values: { rel_humidity_pct: '140' } }).catch((e) => e);
    expect(err).toBeInstanceOf(MeasurementInputError);
    expect(err.errors.rel_humidity_pct).toBeTruthy();
    expect(insert).not.toHaveBeenCalled();
  });
});

describe('addThermalImage', () => {
  it('requires emissivity and refuses non-image files', async () => {
    const base = { jobId: JOB, source: 'file_upload', measured_at: when(), spot_temp: '30', temp_unit: 'C' as const };
    const png = new File([new Uint8Array([1, 2, 3])], 't.png', { type: 'image/png' });
    const noEmissivity = await addThermalImage({ ...base, file: png, emissivity: '' }).catch((e) => e);
    expect(noEmissivity).toBeInstanceOf(MeasurementInputError);
    expect(noEmissivity.errors.emissivity).toBeTruthy();
    const pdf = new File([new Uint8Array([1])], 't.pdf', { type: 'application/pdf' });
    await expect(addThermalImage({ ...base, file: pdf, emissivity: '0.95' })).rejects.toBeInstanceOf(MeasurementInputError);
    expect(insert).not.toHaveBeenCalled();
  });
});

describe('pdfSafe', () => {
  it('maps glyphs Helvetica cannot draw', () => {
    expect(pdfSafe('CO₂ 800 ppm · ε 0.95 · ΔT +18 Δ°F')).toBe('CO2 800 ppm · emissivity 0.95 · Delta T +18 °F');
    expect(pdfSafe('日本')).toBe('??');
  });
});
