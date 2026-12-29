import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useEscapeToClose, useFocusTrap } from '@/lib/a11y/focusTrap';
import type { PresentationPayload, SalesAppointment } from '@/lib/inHomeSales';
import { getSalesPresentation } from '@/lib/inHomeSalesApi';
import { equipmentAge } from '@/lib/salesInsights';
import { useSalesCopy } from './salesCopy';

const box = 'rounded-surface border border-border bg-bg-secondary p-4';
const heading = 'text-sm font-semibold text-text-primary';
const note = 'mt-1 text-sm text-text-secondary';

/** Seller-only preparation sheet. Every line comes from the appointment and the home's records. */
export function VisitPrepDialog({ row, onClose }: { row: SalesAppointment; onClose: () => void }) {
  const ref = useFocusTrap(true);
  useEscapeToClose(true, onClose);
  const { copy, language } = useSalesCopy();
  const [payload, setPayload] = useState<PresentationPayload | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!row.presentation_id) return;
    let cancelled = false;
    getSalesPresentation(row.presentation_id)
      .then((p) => { if (!cancelled) setPayload(p); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [row.presentation_id]);

  const now = new Date();
  const points: string[] = [];
  for (const e of payload?.equipment ?? []) {
    const age = equipmentAge(e.install_date, now);
    if (age !== null && e.expected_lifespan_years > 0 && age >= e.expected_lifespan_years) points.push(`${e.equipment_type}: ${copy.pastLife}`);
    if (e.warranty_expires_at && Date.parse(e.warranty_expires_at) < now.getTime()) points.push(`${e.equipment_type}: ${copy.outOfWarranty}`);
  }
  if (row.from_technician) points.push(row.referred_by ? `${copy.fromTech}: ${row.referred_by}` : copy.fromTech);
  if (!row.customer_phone) points.push(copy.noPhone);
  if (!row.scheduled_datetime) points.push(copy.notScheduled);

  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(language) : '—');
  const records = !row.presentation_id ? copy.afterStart : failed ? copy.loadError : !payload ? copy.loading : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={copy.prepare}>
      <div ref={ref} className="max-h-[92vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-t-3xl border border-border bg-bg-primary p-6 sm:rounded-3xl">
        <h2 className="text-lg font-bold text-text-primary">{copy.prepare}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <section className={box}>
            <h3 className={heading}>{copy.customer}</h3>
            <p className="mt-1 font-display text-3xl text-text-primary">{row.customer_name}</p>
            {row.address && <p className={note}>{row.address}</p>}
            {row.customer_phone && <p className={note} dir="ltr">{row.customer_phone}</p>}
            <h3 className={`${heading} mt-4`}>{copy.callNote}</h3>
            <p className={`${note} whitespace-pre-wrap`}>{row.notes || copy.noNote}</p>
          </section>
          <section className={box}>
            <h3 className={heading}>{copy.keyPoints}</h3>
            {points.length === 0 ? <p className={note}>{copy.noPoints}</p> : (
              <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-text-primary">{points.map((p, i) => <li key={i}>{p}</li>)}</ul>
            )}
          </section>
        </div>
        {records ? <p role="status" className="text-sm text-text-secondary">{records}</p> : payload && (
          <div className="grid gap-4 sm:grid-cols-2">
            <section className={box}>
              <h3 className={heading}>{copy.equipment}</h3>
              {payload.equipment.length === 0 ? <p className={note}>{copy.noEquipment}</p> : payload.equipment.map((e) => {
                const age = equipmentAge(e.install_date, now);
                return <p key={e.id} className={note}>{[e.equipment_type, e.make, e.model].filter(Boolean).join(' ')}: {age === null ? copy.ageUnknown : `${age} ${copy.years}`}</p>;
              })}
            </section>
            <section className={box}>
              <h3 className={heading}>{copy.history}</h3>
              {payload.history.length === 0 ? <p className={note}>{copy.noHistory}</p> : payload.history.slice(0, 6).map((h) => (
                <p key={h.id} className={note}>{day(h.date)}: {h.service_type ?? h.job_status}</p>
              ))}
            </section>
          </div>
        )}
        <section className={box}>
          <h3 className={heading}>{copy.suggestions}</h3>
          <p className="text-xs text-text-secondary">{copy.sellerOnly}</p>
          {[
            ...(payload?.equipment ?? []).flatMap((e) => (equipmentAge(e.install_date, now) === null ? [] : [[copy.sayAge, `${e.equipment_type}: ${equipmentAge(e.install_date, now)} ${copy.years}`]])),
            [copy.bothOwners, copy.whyOwners],
            [copy.showEvery, copy.whyAll],
          ].map(([text, reason], i) => (
            <details key={i} className="border-t border-border py-2 text-sm text-text-primary">
              <summary className="focus-ring min-h-[32px] cursor-pointer">{text}</summary>
              <p className="text-xs text-text-secondary">{copy.why} {reason}</p>
            </details>
          ))}
        </section>
        <Button variant="ghost" className="w-full" onClick={onClose}>{copy.close}</Button>
      </div>
    </div>
  );
}
