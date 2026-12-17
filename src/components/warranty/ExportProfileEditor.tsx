import { useId, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  EXPORT_SOURCES, MAX_COLUMNS, validateProfile,
  type Delimiter, type ExportColumn, type ExportFormat, type ExportLayout, type ExportProfile, type ExportSource,
} from '@/lib/warrantyManufacturerExport';
import { exportErrorMessage, saveProfile } from '@/lib/warrantyManufacturerExportApi';

const inputClass = 'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-placeholder';
const SOURCE_LABELS: Record<ExportSource, string> = {
  claim_number: 'Claim number', rma_number: 'RMA number', claim_status: 'Claim status', submitted_date: 'Submitted date', claim_deadline: 'Filing deadline',
  manufacturer: 'Manufacturer', distributor: 'Distributor', model_number: 'Model number', serial_number: 'Serial number', install_date: 'Install date',
  warranty_expires_at: 'Warranty expires', unit_registered: 'Unit registered', warranty_status_at_failure: 'Warranty status at failure',
  customer_name: 'Customer name', customer_phone: 'Customer phone', property_address: 'Service address', job_completed_date: 'Job completed date',
  service_type: 'Service type', failure_date: 'Failure date', failure_description: 'Failure description', failed_part: 'Failed part',
  part_number: 'Part number (per part)', part_name: 'Part description (per part)', part_quantity: 'Quantity (per part)',
  part_unit_cost: 'Unit cost (per part)', part_line_total: 'Line total (per part)', parts_total: 'Parts total', labor_hours: 'Labor hours',
  labor_cost: 'Labor cost', claimed_amount: 'Claimed amount', photo_count: 'Photos on file',
};

interface Props {
  initial?: ExportProfile | null;
  defaultManufacturer?: string;
  onClose: () => void;
  onSaved: () => void;
}

export function ExportProfileEditor({ initial, defaultManufacturer, onClose, onSaved }: Props) {
  const uid = useId();
  const [key, setKey] = useState(initial?.key ?? '');
  const [label, setLabel] = useState(initial?.label ?? '');
  const [format, setFormat] = useState<ExportFormat>(initial?.format ?? 'csv');
  const [layout, setLayout] = useState<ExportLayout>(initial?.layout ?? 'claim');
  const [delimiter, setDelimiter] = useState<Delimiter>(initial?.delimiter ?? ',');
  const [bom, setBom] = useState(initial?.includeBom ?? true);
  const [makers, setMakers] = useState((initial?.manufacturerMatch ?? (defaultManufacturer ? [defaultManufacturer.toLowerCase()] : [])).join(', '));
  const [spec, setSpec] = useState(initial?.specReference ?? '');
  const [cols, setCols] = useState<ExportColumn[]>(initial?.columns ?? [{ header: '', source: 'serial_number' }]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const draft = (): ExportProfile => ({
    id: initial?.id ?? null, key: key.trim(), label: label.trim(), format, layout, delimiter, includeBom: bom,
    manufacturerMatch: makers.split(',').map((m) => m.trim().toLowerCase()).filter(Boolean), specReference: spec.trim() || null,
    columns: cols.map((c) => ({ ...c, header: c.header.trim() })), builtin: false,
  });

  async function save() {
    const p = draft();
    const errs = validateProfile(p);
    setErrors(errs);
    if (errs.length) return;
    setBusy(true);
    try {
      await saveProfile(p);
      onSaved();
    } catch (e) {
      setErrors([exportErrorMessage(e)]);
    } finally {
      setBusy(false);
    }
  }
  const setCol = (i: number, patch: Partial<ExportColumn>) => setCols((c) => c.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-border bg-bg-secondary p-5 sm:rounded-2xl">
        <h2 id={`${uid}-t`} className="text-lg font-semibold text-text-primary">{initial ? 'Edit export format' : 'Add a manufacturer export format'}</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Copy the column names from the manufacturer&apos;s own claim form or portal. Vireek does not ship manufacturer formats, so name the document you copied from.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-text-primary">Short key
            <input className={`${inputClass} mt-1`} value={key} disabled={Boolean(initial)} maxLength={40} placeholder="acme_csv" onChange={(e) => setKey(e.target.value)} />
          </label>
          <label className="text-sm text-text-primary">Name
            <input className={`${inputClass} mt-1`} value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label className="text-sm text-text-primary">File type
            <select className={`${inputClass} mt-1`} value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
              <option value="csv">CSV</option><option value="pdf">PDF</option>
            </select>
          </label>
          <label className="text-sm text-text-primary">Rows
            <select className={`${inputClass} mt-1`} value={layout} onChange={(e) => setLayout(e.target.value as ExportLayout)}>
              <option value="claim">One row per claim</option><option value="part_lines">One row per part</option>
            </select>
          </label>
          <label className="text-sm text-text-primary sm:col-span-2">Manufacturers this applies to (comma separated, empty = all)
            <input className={`${inputClass} mt-1`} value={makers} onChange={(e) => setMakers(e.target.value)} />
          </label>
          <label className="text-sm text-text-primary sm:col-span-2">Where these columns come from (form name, version or link)
            <input className={`${inputClass} mt-1`} value={spec} maxLength={300} onChange={(e) => setSpec(e.target.value)} />
          </label>
          {format === 'csv' && (
            <>
              <label className="text-sm text-text-primary">Separator
                <select className={`${inputClass} mt-1`} value={delimiter} onChange={(e) => setDelimiter(e.target.value as Delimiter)}>
                  <option value=",">Comma</option><option value=";">Semicolon</option><option value={'\t'}>Tab</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pt-6 text-sm text-text-primary">
                <input type="checkbox" checked={bom} onChange={(e) => setBom(e.target.checked)} />Add a byte-order mark (helps Excel with accents)
              </label>
            </>
          )}
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium text-text-primary">Columns, in order</legend>
          <ul className="mt-2 space-y-2">
            {cols.map((c, i) => (
              <li key={i} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-2">
                <input aria-label={`Column ${i + 1} header`} className={inputClass} value={c.header} maxLength={80} placeholder="Header as the manufacturer names it" onChange={(e) => setCol(i, { header: e.target.value })} />
                <select aria-label={`Column ${i + 1} value`} className={inputClass} value={c.source} onChange={(e) => setCol(i, { source: e.target.value as ExportSource })}>
                  {EXPORT_SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
                </select>
                <label className="flex items-center gap-1 text-xs text-text-secondary">
                  <input type="checkbox" checked={c.required === true} onChange={(e) => setCol(i, { required: e.target.checked })} />Required
                </label>
                <button type="button" aria-label={`Remove column ${i + 1}`} disabled={cols.length === 1} onClick={() => setCols((x) => x.filter((_, j) => j !== i))}
                  className="focus-ring flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-danger/10 hover:text-danger disabled:opacity-40">
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={cols.length >= MAX_COLUMNS} onClick={() => setCols((x) => [...x, { header: '', source: 'serial_number' }])}
            className="focus-ring mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm text-text-primary disabled:opacity-50">
            <Plus size={16} aria-hidden />Add column
          </button>
        </fieldset>

        {errors.length > 0 && (
          <ul role="alert" className="mt-4 list-disc space-y-1 pl-5 text-sm text-danger">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="focus-ring min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary">Cancel</button>
          <button type="button" disabled={busy} onClick={() => void save()} className="focus-ring min-h-[44px] rounded-xl bg-accent px-4 text-sm font-medium text-on-accent disabled:opacity-50">Save format</button>
        </div>
      </div>
    </div>
  );
}
