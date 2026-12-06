import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, ShieldCheck, Thermometer } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/contexts/ToastContext';
import { NOTE_MAX, SOURCE_LABEL, TYPE_LABEL, describeMeasurement, type TempUnit } from '@/lib/jobMeasurements';
import {
  formatDateTime,
  refreshReportMeasurements,
  updateReportMeasurements,
  type ReportDetail,
  type ReportMeasurementView,
} from '@/lib/inspectionReports';
import { shortHash } from '@/lib/jobEvidenceChain';

interface Edit { include: boolean; note: string }

export function ReportMeasurementsSection({
  detail,
  unit,
  onUnitChange,
  onApply,
}: {
  detail: ReportDetail;
  unit: TempUnit;
  onUnitChange: (u: TempUnit) => void;
  onApply: (d: ReportDetail) => void;
}) {
  const { toast } = useToast();
  const isDraft = detail.report.status === 'draft';
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [busy, setBusy] = useState<null | 'save' | 'refresh'>(null);

  // Reset local edits whenever a fresh snapshot arrives from the server.
  useEffect(() => {
    setEdits(Object.fromEntries(detail.measurements.map((m) => [m.id, { include: m.include, note: m.note }])));
  }, [detail.measurements]);

  const dirty = useMemo(
    () => detail.measurements.some((m) => edits[m.id] && (edits[m.id].include !== m.include || edits[m.id].note !== m.note)),
    [detail.measurements, edits],
  );
  const shown: ReportMeasurementView[] = isDraft ? detail.measurements : detail.measurements.filter((m) => m.include);

  // Nothing recorded and nothing to review: keep the report uncluttered.
  if (shown.length === 0 && !isDraft) return null;

  const run = async (kind: 'save' | 'refresh', fn: () => Promise<ReportDetail>, ok: string) => {
    setBusy(kind);
    try {
      onApply(await fn());
      toast(ok, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Something went wrong. Please try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="space-y-4 p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-text-primary"><Icon icon={Thermometer} size="md" /> Measurements</h2>
        <div role="group" aria-label="Temperature unit" className="flex gap-1">
          {(['C', 'F'] as const).map((u) => (
            <Button key={u} type="button" size="sm" variant={unit === u ? 'primary' : 'secondary'} aria-pressed={unit === u} onClick={() => onUnitChange(u)}>°{u}</Button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-text-secondary">No air-quality or thermal measurements were recorded on this job.</p>
      ) : (
        <ul className="space-y-3">
          {shown.map((m) => {
            const e = edits[m.id] ?? { include: m.include, note: m.note };
            return (
              <li key={m.id} className="space-y-2 rounded-xl border border-border p-3 text-sm">
                <div className="flex gap-3">
                  {m.image_url && <img src={m.image_url} alt={`Thermal image${m.location_label ? ` — ${m.location_label}` : ''}`} loading="lazy" className="h-24 w-32 rounded-lg object-cover" />}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium text-text-primary">{TYPE_LABEL[m.type]}{m.location_label ? ` · ${m.location_label}` : ''}</p>
                    <p className="text-text-primary">{describeMeasurement(m, unit)}</p>
                    <p className="text-xs text-text-secondary">
                      {formatDateTime(m.measured_at)} · {SOURCE_LABEL[m.source]}{m.device_label ? ` · ${m.device_label}` : ''}
                    </p>
                    {m.image && <p className="text-xs text-text-secondary">Image fingerprint (SHA-256): <code>{shortHash(m.image.sha256)}</code></p>}
                    {m.chain_entry_id && <p className="flex items-center gap-1 text-xs text-success"><Icon icon={ShieldCheck} size="micro" /> Recorded in the job evidence chain</p>}
                    {!isDraft && m.note && <p className="text-text-secondary">{m.note}</p>}
                  </div>
                </div>
                {isDraft && (
                  <div className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-end">
                    <label className="flex items-center gap-2 text-sm text-text-primary">
                      <input type="checkbox" checked={e.include} onChange={(ev) => setEdits((s) => ({ ...s, [m.id]: { ...e, include: ev.target.checked } }))} />
                      Show to customer
                    </label>
                    <Input label="Caption (optional)" value={e.note} maxLength={NOTE_MAX} onChange={(ev) => setEdits((s) => ({ ...s, [m.id]: { ...e, note: ev.target.value } }))} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-text-secondary">
        Values are shown as recorded. Vireek does not judge whether a reading is acceptable. The image fingerprint is calculated on the technician’s device and shows the file has not changed since it was stored; it does not prove the instrument or the device clock was accurate.
      </p>

      {isDraft && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={!dirty || busy !== null} loading={busy === 'save'} loadingLabel="Saving…"
            onClick={() => void run('save', () => updateReportMeasurements(detail.report.id, detail.measurements.map((m) => ({ id: m.id, include: (edits[m.id] ?? m).include, note: (edits[m.id] ?? m).note }))), 'Measurements saved.')}>
            <Icon icon={Save} size="sm" /> Save measurement choices
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={busy !== null || dirty} loading={busy === 'refresh'} loadingLabel="Checking…"
            onClick={() => void run('refresh', () => refreshReportMeasurements(detail.report.id), 'Measurements updated from the job.')}>
            <Icon icon={RefreshCw} size="sm" /> Pull in new measurements
          </Button>
        </div>
      )}
    </Card>
  );
}
