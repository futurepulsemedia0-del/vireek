import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { generateSlots, type BusyInterval } from '@/lib/bookingPolicy';
import { loadUpcomingBusy, type LoadedBookingSettings } from '@/lib/bookingSettings';
import { resolveServiceArea, type ServiceArea } from '@/lib/serviceAreas';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import { Chip, Gate, Panel, inputCls } from './parts';
import type { StudioData } from './useStudioData';

const STEPS = ['service', 'address', 'time', 'details'] as const;

function Flow({ loaded, busy, areas, ownerId }: { loaded: LoadedBookingSettings; busy: BusyInterval[]; areas: ServiceArea[]; ownerId: string }) {
  const { t, lang } = useStudioT();
  const s = loaded.settings;
  const services = loaded.services.filter((x) => !s.hiddenServices.includes(x));
  const [step, setStep] = useState(0);
  const [service, setService] = useState('');
  const [zip, setZip] = useState('');
  const [outside, setOutside] = useState(false);
  const [slot, setSlot] = useState<Date | null>(null);
  const [freshBusy, setFreshBusy] = useState(busy);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [result, setResult] = useState<'taken' | 'error' | null>(null);
  const [checking, setChecking] = useState(false);
  const policy = { ...s, holidays: loaded.holidays };
  const slots = generateSlots(policy, freshBusy, new Date(), 8);
  const when = new Intl.DateTimeFormat(lang, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  const reset = () => { setStep(0); setService(''); setZip(''); setSlot(null); setName(''); setPhone(''); setResult(null); setOutside(false); };

  const checkAddress = () => {
    const out = resolveServiceArea(areas, { postalCode: zip }).status === 'out_of_area';
    setOutside(out);
    if (!out) setStep(2);
  };

  // Race check: re-read real jobs right before "confirming", exactly where a double booking would happen.
  const confirm = async () => {
    if (!slot) return;
    setChecking(true);
    setResult(null);
    try {
      const latest = await loadUpcomingBusy(ownerId, s.windowDays);
      setFreshBusy(latest);
      const stillFree = generateSlots(policy, latest, new Date(), 2000).some((x) => x.getTime() === slot.getTime());
      if (stillFree) setStep(4);
      else { setResult('taken'); setSlot(null); setStep(2); }
    } catch {
      setResult('error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Panel title={t('flow.title')} className="mx-auto max-w-lg">
      <ol className="flex flex-wrap gap-2">
        {STEPS.map((k, i) => (
          <li key={k} aria-current={i === step ? 'step' : undefined}>
            <Chip tone={i < step ? 'ok' : i === step ? 'live' : 'off'}>{t(`flow.steps.${k}`)}</Chip>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2">
        {step === 0 && (services.length === 0
          ? <p className="text-sm text-text-secondary">{t('flow.noServices')}</p>
          : services.map((x) => <Button key={x} variant="secondary" fullWidth onClick={() => { setService(x); setStep(1); }}>{x}</Button>))}
        {step === 1 && (
          <>
            <input className={inputCls} value={zip} autoComplete="postal-code" aria-label={t('flow.zip')} placeholder={t('flow.zip')} onChange={(e) => { setZip(e.target.value); setOutside(false); }} />
            {outside && <p role="alert"><Chip tone="bad">{t('flow.outside')}</Chip></p>}
            <Button disabled={!zip.trim()} onClick={checkAddress}>{t('flow.next')}</Button>
          </>
        )}
        {step === 2 && (
          <>
            {result === 'taken' && <p role="alert"><Chip tone="bad">{t('flow.taken')}</Chip></p>}
            {slots.length === 0
              ? <p className="text-sm text-text-secondary">{t('rules.none')}</p>
              : slots.map((x) => <Button key={x.getTime()} variant="secondary" fullWidth onClick={() => { setSlot(x); setResult(null); setStep(3); }}>{when.format(x)}</Button>)}
          </>
        )}
        {step === 3 && slot && (
          <>
            <p className="text-sm text-text-primary">{service} · {when.format(slot)}</p>
            <input className={inputCls} value={name} autoComplete="off" aria-label={t('flow.name')} placeholder={t('flow.name')} onChange={(e) => setName(e.target.value)} />
            <input className={inputCls} value={phone} type="tel" autoComplete="off" aria-label={t('flow.phone')} placeholder={t('flow.phone')} onChange={(e) => setPhone(e.target.value)} />
            {result === 'error' && <p role="alert" className="text-xs text-danger-text">{t('common.error')}</p>}
            <Button loading={checking} disabled={!name.trim() || !phone.trim()} onClick={confirm}>{t('flow.confirm')}</Button>
          </>
        )}
        {step === 4 && slot && (
          <>
            <p role="status"><Chip tone="ok">{t('flow.done')}</Chip></p>
            <p className="text-sm text-text-secondary">{service} · {when.format(slot)}</p>
          </>
        )}
        {step > 0 && <Button variant="ghost" onClick={reset}>{t('flow.restart')}</Button>}
      </div>
    </Panel>
  );
}

export function FlowTab({ data, ownerId }: { data: StudioData; ownerId: string }) {
  return (
    <Gate source={data.booking}>{(loaded) => (
      <Gate source={data.busy}>{(busy) => (
        <Gate source={data.areas}>{(areas) => <Flow loaded={loaded} busy={busy} areas={areas} ownerId={ownerId} />}</Gate>
      )}</Gate>
    )}</Gate>
  );
}
