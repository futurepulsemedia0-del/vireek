import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ShieldAlert, ShieldCheck, Thermometer, Wind } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input, Textarea } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { EmptyStateError, EmptyStateInline } from '@/components/EmptyState';
import { SkeletonCard } from '@/components/Skeleton';
import { useToast } from '@/contexts/ToastContext';
import {
  IAQ_FIELDS,
  SOURCE_LABEL,
  TYPE_LABEL,
  MEASUREMENT_SOURCES,
  MeasurementInputError,
  addIaqReading,
  addThermalImage,
  describeMeasurement,
  formatDeltaT,
  formatTemp,
  getThermalImageUrl,
  listJobMeasurements,
  toReportMeasurement,
  type FieldErrors,
  type MeasurementRow,
  type TempUnit,
} from '@/lib/jobMeasurements';

type Kind = 'iaq' | 'thermal';

/** datetime-local value for "now" in the user's own timezone. */
function nowLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
const toIso = (local: string): string => (local ? new Date(local).toISOString() : '');
const fmtTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function ThermalThumb({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    getThermalImageUrl(path).then((u) => { if (live) { setUrl(u); setFailed(!u); } }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [path]);
  if (failed) return <div className="flex h-16 w-20 items-center justify-center rounded-lg bg-bg-tertiary text-xs text-text-secondary">No preview</div>;
  if (!url) return <div className="h-16 w-20 animate-pulse rounded-lg bg-bg-tertiary" aria-hidden="true" />;
  return <img src={url} alt="Thermal image" loading="lazy" className="h-16 w-20 rounded-lg object-cover" />;
}

function MeasurementItem({ row, unit, onCorrect }: { row: MeasurementRow; unit: TempUnit; onCorrect?: () => void }) {
  const m = toReportMeasurement(row);
  const sealed = !!row.chain_entry_id;
  return (
    <li className="flex gap-3 rounded-xl border border-border bg-bg-primary p-3">
      {m?.image && <ThermalThumb path={m.image.path} />}
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="flex flex-wrap items-center gap-x-2 font-medium text-text-primary">
          <Icon icon={row.measurement_type === 'iaq_reading' ? Wind : Thermometer} size="sm" />
          {TYPE_LABEL[row.measurement_type]}
          {row.location_label && <span className="font-normal text-text-secondary">· {row.location_label}</span>}
        </p>
        <p className="text-text-primary">{m ? describeMeasurement(m, unit) : 'Unreadable measurement'}</p>
        {m?.thermal?.delta_t_c != null && <p className="text-xs text-text-secondary">ΔT {formatDeltaT(m.thermal.delta_t_c, unit)} (spot − reference)</p>}
        {row.note && <p className="text-text-secondary">{row.note}</p>}
        <p className="text-xs text-text-secondary">
          {fmtTime(row.measured_at)} · {SOURCE_LABEL[row.source]}
          {row.device_label ? ` · ${row.device_label}` : ''}
          {row.captured_by_name ? ` · ${row.captured_by_name}` : ''}
        </p>
        <p className={`flex items-center gap-1 text-xs ${sealed ? 'text-success' : 'text-warning'}`}>
          <Icon icon={sealed ? ShieldCheck : ShieldAlert} size="micro" />
          {sealed ? 'Recorded in the job evidence chain' : 'Saved, but not recorded in the evidence chain'}
        </p>
        {onCorrect && <Button type="button" size="sm" variant="secondary" onClick={onCorrect}>Add a correction</Button>}
      </div>
    </li>
  );
}

export function JobMeasurementsPanel({ jobId, canEdit }: { jobId: string; canEdit: boolean }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<MeasurementRow[] | null>(null);
  const [error, setError] = useState(false);
  const [unit, setUnit] = useState<TempUnit>('C');
  const [kind, setKind] = useState<Kind | null>(null);
  const [supersedesId, setSupersedesId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [form, setForm] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      setRows(await listJobMeasurements(jobId));
    } catch {
      setError(true);
    }
  }, [jobId]);
  useEffect(() => { void load(); }, [load]);

  const open = (k: Kind, replaces: string | null = null) => {
    setKind(k);
    setSupersedesId(replaces);
    setErrors({});
    setFile(null);
    setForm({ source: 'manual', measured_at: nowLocal(), temp_unit: unit });
  };
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (busy || !kind) return;
    setBusy(true);
    setErrors({});
    try {
      const common = { jobId, supersedesId, source: form.source, device_label: form.device_label, measured_at: toIso(form.measured_at), location_label: form.location_label, note: form.note };
      if (kind === 'iaq') {
        const values: Record<string, string> = {};
        for (const f of IAQ_FIELDS) values[f.key] = form[f.key] ?? '';
        await addIaqReading({ ...common, values });
      } else {
        if (!file) throw new MeasurementInputError({ image: 'Choose the thermal image file.' });
        await addThermalImage({
          ...common, file,
          emissivity: form.emissivity ?? '', spot_temp: form.spot_temp ?? '', reference_temp: form.reference_temp,
          reflected_temp: form.reflected_temp, ambient_temp: form.ambient_temp, temp_unit: (form.temp_unit as TempUnit) || 'C',
        });
      }
      toast('Measurement saved.', 'success');
      setKind(null);
      await load();
    } catch (e) {
      if (e instanceof MeasurementInputError) setErrors(e.errors);
      else toast(e instanceof Error ? e.message : 'Could not save the measurement.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k];

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-text-primary">Air quality &amp; thermal measurements</h2>
        <div role="group" aria-label="Temperature unit" className="flex gap-1">
          {(['C', 'F'] as const).map((u) => (
            <Button key={u} type="button" size="sm" variant={unit === u ? 'primary' : 'secondary'} aria-pressed={unit === u} onClick={() => setUnit(u)}>°{u}</Button>
          ))}
        </div>
      </div>
      <p className="text-xs text-text-secondary">
        Readings are stored as entered with who recorded them and when. Vireek does not rate a reading as good or bad — judge it against the standard that applies to your job.
      </p>

      {error ? (
        <EmptyStateError icon={Thermometer} title="Couldn’t load measurements" description="Check your connection and try again." onRetry={() => void load()} />
      ) : rows === null ? (
        <SkeletonCard rows={2} />
      ) : rows.length === 0 ? (
        <EmptyStateInline text="No measurements on this job yet." />
      ) : (
        <ul className="space-y-2" aria-live="polite">{rows.map((r) => <MeasurementItem key={r.id} row={r} unit={unit} onCorrect={canEdit && !kind ? () => open(r.measurement_type === 'iaq_reading' ? 'iaq' : 'thermal', r.id) : undefined} />)}</ul>
      )}

      {canEdit && !kind && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => open('iaq')}><Icon icon={Wind} size="sm" /> Add air quality reading</Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => open('thermal')}><Icon icon={Camera} size="sm" /> Add thermal image</Button>
        </div>
      )}

      {canEdit && kind && (
        <div className="space-y-3 rounded-xl bg-bg-tertiary p-4" role="group" aria-label={kind === 'iaq' ? 'New air quality reading' : 'New thermal image'}>
          {kind === 'iaq' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {IAQ_FIELDS.map((f) => (
                <Input key={f.key} label={`${f.label} (${f.unit})`} inputMode="decimal" value={form[f.key] ?? ''} onChange={set(f.key)} error={err(f.key)} endAdornment={f.unit} />
              ))}
              {err('values') && <p role="alert" className="text-sm text-danger sm:col-span-2">{err('values')}</p>}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="thermal-file" className="mb-1 block text-sm font-medium text-text-primary">Thermal image *</label>
                <input id="thermal-file" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic" capture="environment"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-invalid={!!err('image')} className="focus-ring block w-full text-sm" />
                {err('image') && <p role="alert" className="mt-1 text-sm text-danger">{err('image')}</p>}
              </div>
              <Select label="Entered in" value={form.temp_unit ?? 'C'} onChange={set('temp_unit')}>
                <option value="C">°C</option><option value="F">°F</option>
              </Select>
              <Input label="Emissivity set on the camera *" inputMode="decimal" value={form.emissivity ?? ''} onChange={set('emissivity')} error={err('emissivity')} helperText="0.01–1.00, exactly as on the camera." />
              <Input label="Spot temperature *" inputMode="decimal" value={form.spot_temp ?? ''} onChange={set('spot_temp')} error={err('spot_temp')} />
              <Input label="Reference temperature" inputMode="decimal" value={form.reference_temp ?? ''} onChange={set('reference_temp')} error={err('reference_temp')} helperText="ΔT is calculated as spot − reference." />
              <Input label="Reflected temperature" inputMode="decimal" value={form.reflected_temp ?? ''} onChange={set('reflected_temp')} error={err('reflected_temp')} />
              <Input label="Ambient temperature" inputMode="decimal" value={form.ambient_temp ?? ''} onChange={set('ambient_temp')} error={err('ambient_temp')} />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Location (optional)" value={form.location_label ?? ''} onChange={set('location_label')} maxLength={120} placeholder="e.g. Kitchen, north wall" />
            <Input label="When was it measured? *" type="datetime-local" value={form.measured_at ?? ''} onChange={set('measured_at')} error={err('measured_at')} />
            <Select label="How was it taken? *" value={form.source ?? 'manual'} onChange={set('source')} error={err('source')}>
              {MEASUREMENT_SOURCES.filter((s) => (kind === 'iaq' ? s !== 'file_upload' : s !== 'instrument_ble')).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
            </Select>
            <Input label={`Instrument / device${form.source === 'instrument_ble' || form.source === 'device_import' ? ' *' : ' (optional)'}`} value={form.device_label ?? ''} onChange={set('device_label')} error={err('device_label')} maxLength={120} />
          </div>
          <Textarea label="Note (optional)" value={form.note ?? ''} onChange={set('note')} maxLength={500} rows={2} />

          <div className="flex gap-2">
            <Button type="button" size="sm" loading={busy} loadingLabel="Saving…" onClick={() => void submit()}>Save measurement</Button>
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setKind(null)}>Cancel</Button>
          </div>
          <p className="text-xs text-text-secondary">Saved measurements can’t be edited. A correction replaces the original in new reports; the original stays in the evidence chain.</p>
        </div>
      )}
    </Card>
  );
}
