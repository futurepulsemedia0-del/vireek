import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { PortalStudioExtras } from '@/components/PortalStudioExtras';
import { PortalRequestQueue } from '@/components/PortalRequestQueue';
import { PortalPhonePreview, PortalJourneyStats } from '@/components/PortalStudioInsights';

const SURFACES = {
  submit: ['Submit a request', 'ثبت درخواست'], quote: ['Quotes', 'پیش‌فاکتور'],
  booking: ['Booking', 'رزرو'], pay: ['Payments', 'پرداخت'],
  history: ['History', 'سوابق'], equipment: ['Equipment', 'تجهیزات'], wallet: ['Wallet pass', 'کارت کیف پول'],
} as const;
const FIELDS = {
  price: ['Quote prices', 'قیمت پیش‌فاکتور'], notes: ['Job summaries', 'خلاصه‌ی کارها'],
} as const;
type Surface = keyof typeof SURFACES;
type Field = keyof typeof FIELDS;
type Config = { surfaces: Record<Surface, boolean>; visibility: Record<Field, boolean> };

const SK = Object.keys(SURFACES) as Surface[];
const FK = Object.keys(FIELDS) as Field[];
const build = (on: readonly string[], vis: readonly string[]): Config => ({
  surfaces: Object.fromEntries(SK.map((k) => [k, on.includes(k)])) as Config['surfaces'],
  visibility: Object.fromEntries(FK.map((k) => [k, vis.includes(k)])) as Config['visibility'],
});
const SAFE_VIS = ['price', 'notes'];
const DEFAULT = build(SK, SAFE_VIS);
const TEMPLATES = [
  { label: ['Simple', 'ساده'], surfaces: ['submit', 'quote', 'booking', 'tracking'] },
  { label: ['Full', 'کامل'], surfaces: SK.filter((k) => k !== 'wallet') },
  { label: ['Payment only', 'فقط پرداخت'], surfaces: ['pay'] },
] as const;
const read = (raw: unknown): Config => {
  const c = (raw ?? {}) as Partial<Config>;
  return { surfaces: { ...DEFAULT.surfaces, ...c.surfaces }, visibility: { ...DEFAULT.visibility, ...c.visibility } };
};
const same = (a: Config, b: Config) =>
  SK.every((k) => a.surfaces[k] === b.surfaces[k]) && FK.every((k) => a.visibility[k] === b.visibility[k]);

function Toggle({ label, on, disabled, onClick }: { label: string; on: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick}
      className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-border text-sm text-text-primary last:border-0 disabled:opacity-60">
      <span>{label}</span>
      <span className={`flex h-5 w-9 shrink-0 rounded-full p-0.5 ${on ? 'justify-end bg-accent' : 'justify-start border border-border bg-bg-tertiary'}`}>
        <span className="h-4 w-4 rounded-full bg-bg-primary shadow" />
      </span>
    </button>
  );
}

export function PortalStudioPage() {
  const { profile, isOwner, permissions, teamMember } = useAuth();
  const { i18n } = useTranslation();
  const fa = i18n.language?.startsWith('fa');
  const l = (p: readonly [string, string]) => p[fa ? 1 : 0];
  const owner = isOwner ? profile?.id : teamMember?.account_owner_id;
  const canEdit = isOwner || !!permissions.can_edit_business_profile;

  const [draft, setDraft] = useState(DEFAULT);
  const [saved, setSaved] = useState(DEFAULT);
  const [previous, setPrevious] = useState<Config | null>(null);
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'loadError'>('loading');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!owner) return;
    setStatus('loading'); setError(''); setPrevious(null);
    const { data, error: e } = await supabase.from('portal_studio_config')
      .select('config, version').eq('user_id', owner).maybeSingle();
    if (e) { setStatus('loadError'); return; }
    const next = read(data?.config);
    setDraft(next); setSaved(next); setVersion(data?.version ?? 0); setStatus('ready');
  }, [owner]);
  useEffect(() => { void load(); }, [load]);

  const dirty = !same(draft, saved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = async (config: Config, undoTo: Config | null) => {
    if (!owner || !canEdit) return;
    setStatus('saving'); setError('');
    const table = supabase.from('portal_studio_config');
    const row = { config, version: version + 1, updated_at: new Date().toISOString() };
    // version check: never overwrite a teammate's newer save
    const query = version === 0
      ? table.insert({ ...row, user_id: owner })
      : table.update(row).eq('user_id', owner).eq('version', version);
    const { data, error: e } = await query.select('version').maybeSingle();
    setStatus('ready');
    if (e || !data) {
      setError(l(['Not saved. Someone may have changed it; reload and try again.', 'ذخیره نشد. شاید شخص دیگری تغییرش داده؛ دوباره بارگذاری کنید.']));
      return;
    }
    setDraft(config); setSaved(config); setVersion(data.version); setPrevious(undoTo);
  };

  const locked = !canEdit || status !== 'ready';

  return (
    <DashboardLayout activeLabel="Branding">
      <div dir={fa ? 'rtl' : 'ltr'} className="mx-auto max-w-5xl space-y-4 p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-text-primary">{l(['Customer Portal Studio', 'استودیوی پورتال مشتری'])}</h1>
          <div className="flex gap-2">
            {previous && !dirty && (
              <Button variant="secondary" disabled={locked} onClick={() => void save(previous, null)}>{l(['Undo publish', 'بازگرداندن'])}</Button>
            )}
            <Button disabled={locked || !dirty} onClick={() => void save(draft, saved)}>
              {status === 'saving' ? l(['Saving…', 'در حال ذخیره…']) : l(['Publish', 'انتشار'])}
            </Button>
          </div>
        </header>
        {!canEdit && <p role="status" className="text-sm text-text-primary">{l(['View only.', 'فقط مشاهده.'])}</p>}
        {error && <p role="alert" className="text-sm text-text-primary">{error}</p>}

        {status === 'loading' ? (
          <p role="status" className="text-sm text-text-primary">{l(['Loading…', 'در حال بارگذاری…'])}</p>
        ) : status === 'loadError' ? (
          <Button variant="secondary" onClick={() => void load()}>{l(['Could not load. Try again', 'بارگذاری نشد. تلاش دوباره'])}</Button>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {TEMPLATES.map((tpl) => {
                  const next = build(tpl.surfaces, SAFE_VIS);
                  return (
                    <button type="button" key={tpl.label[0]} disabled={locked} aria-pressed={same(draft, next)} onClick={() => setDraft(next)}
                      className="min-h-11 rounded-control border border-border p-3 text-start text-sm font-semibold text-text-primary aria-pressed:bg-bg-tertiary disabled:opacity-60">
                      {l(tpl.label)}
                    </button>
                  );
                })}
              </div>
              <Card className="p-4">
                <h2 className="mb-2 font-semibold text-text-primary">{l(['Sections', 'بخش‌ها'])}</h2>
                {SK.map((k) => (
                  <Toggle key={k} label={l(SURFACES[k])} on={draft.surfaces[k]} disabled={locked}
                    onClick={() => setDraft((d) => ({ ...d, surfaces: { ...d.surfaces, [k]: !d.surfaces[k] } }))} />
                ))}
              </Card>
              <Card className="p-4">
                <h2 className="mb-2 font-semibold text-text-primary">{l(['Visibility and privacy', 'نمایش و حریم خصوصی'])}</h2>
                {FK.map((k) => (
                  <Toggle key={k} label={l(FIELDS[k])} on={draft.visibility[k]} disabled={locked}
                    onClick={() => setDraft((d) => ({ ...d, visibility: { ...d.visibility, [k]: !d.visibility[k] } }))} />
                ))}
              </Card>
            </div>
            <PortalPhonePreview owner={owner} business={profile?.company_name} surfaces={draft.surfaces} />
          </div>
        )}
        {owner && <PortalJourneyStats />}
        {owner && <PortalRequestQueue owner={owner} />}
        {owner && <PortalStudioExtras owner={owner} canEdit={canEdit} />}
      </div>
    </DashboardLayout>
  );
}
