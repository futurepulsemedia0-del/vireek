import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { validateSettings, type BusyInterval } from '@/lib/bookingPolicy';
import { loadBookingSettings, saveBookingSettings, type LoadedBookingSettings } from '@/lib/bookingSettings';
import { daySlots, firstBookableDay, type DayPolicy } from '@/lib/widgetStudio';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import { Chip, EditLink, Gate, Panel, inputCls, rowCls } from './parts';
import type { StudioData } from './useStudioData';

const FIELDS = [
  { key: 'leadTimeHours', label: 'rules.notice', error: 'leadTime' },
  { key: 'bufferBefore', label: 'rules.before', error: 'bufferBefore' },
  { key: 'bufferAfter', label: 'rules.after', error: 'bufferAfter' },
] as const;

function RulesForm({ loaded, busy, ownerId, data }: { loaded: LoadedBookingSettings; busy: BusyInterval[]; ownerId: string; data: StudioData }) {
  const { t, lang } = useStudioT();
  const { toast } = useToast();
  const s = loaded.settings;
  const [values, setValues] = useState({ leadTimeHours: String(s.leadTimeHours), bufferBefore: String(s.bufferBefore), bufferAfter: String(s.bufferAfter) });
  const [saving, setSaving] = useState(false);
  const num = (v: string) => (v.trim() === '' ? Number.NaN : Number(v));
  const draft = { ...s, leadTimeHours: num(values.leadTimeHours), bufferBefore: num(values.bufferBefore), bufferAfter: num(values.bufferAfter) };
  const errors = validateSettings(draft);
  const invalid = FIELDS.some((f) => errors[f.error]);
  const dirty = FIELDS.some((f) => draft[f.key] !== s[f.key]);
  const now = new Date();
  const policy: DayPolicy = { ...(invalid ? s : draft), holidays: loaded.holidays };
  const day = firstBookableDay(policy, busy, now);
  const slots = day ? daySlots(policy, busy, day, now) : [];
  const openCount = slots.filter((x) => x.status === 'open').length;
  const time = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' });

  const save = async () => {
    setSaving(true);
    try {
      // Merge only these three fields into the freshest row, so other edits survive.
      const latest = await loadBookingSettings(ownerId);
      const result = await saveBookingSettings(
        ownerId,
        { ...latest.settings, leadTimeHours: draft.leadTimeHours, bufferBefore: draft.bufferBefore, bufferAfter: draft.bufferAfter },
        latest.services,
        latest.hasProfile,
      );
      if (!result.ok) throw new Error(result.reason);
      toast(t('common.saved'), 'success');
      data.booking.reload();
    } catch {
      toast(t('common.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title={t('rules.title')} className="self-start">
        {FIELDS.map((f) => (
          <label key={f.key} className="block text-xs font-medium text-text-secondary">
            {t(f.label)}
            <input type="number" min={0} inputMode="numeric" className={`${inputCls} mt-1`} value={values[f.key]} aria-invalid={!!errors[f.error]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
            {errors[f.error] && <span role="alert" className="mt-1 block text-danger-text">{errors[f.error]}</span>}
          </label>
        ))}
        <p className="text-xs text-text-secondary">{dirty ? t('rules.unsaved') : t('rules.hint')}</p>
        <Button size="sm" loading={saving} disabled={invalid || !dirty} onClick={save}>{t('common.save')}</Button>
        <EditLink to="/dashboard/booking-settings" />
      </Panel>
      <Panel title={day ? t('rules.sees', { day: new Intl.DateTimeFormat(lang, { weekday: 'short', month: 'short', day: 'numeric' }).format(day), interpolation: { escapeValue: false } }) : t('rules.title')}>
        {!day ? <p className="text-sm text-text-secondary">{t('rules.none')}</p> : (
          <>
            <p aria-live="polite" className="text-xs text-text-secondary">{t('rules.counts', { open: openCount, hidden: slots.length - openCount })}</p>
            <ul>
              {slots.map((x) => (
                <li key={x.start.getTime()} className={rowCls}>
                  <span className="tabular-nums text-text-primary">{time.format(x.start)}</span>
                  <Chip tone={x.status === 'open' ? 'ok' : 'off'}>{t(`slot.${x.status}`)}</Chip>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="text-xs text-text-secondary">{t('rules.capacity')}</p>
      </Panel>
    </div>
  );
}

export function RulesTab({ data, ownerId }: { data: StudioData; ownerId: string }) {
  return (
    <Gate source={data.booking}>{(loaded) => (
      <Gate source={data.busy}>{(busy) => (
        <RulesForm key={`${loaded.settings.leadTimeHours}-${loaded.settings.bufferBefore}-${loaded.settings.bufferAfter}`} loaded={loaded} busy={busy} ownerId={ownerId} data={data} />
      )}</Gate>
    )}</Gate>
  );
}
