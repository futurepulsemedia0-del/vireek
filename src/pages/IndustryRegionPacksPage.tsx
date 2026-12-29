/** Industry & Regional Packs: /dashboard/packs. Real data only; writes go through set_regional_pack(). */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { SkeletonCardList } from '@/components/Skeleton';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRegionalPacks } from '@/hooks/useRegionalPacks';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';
import { PACKS, PAYMENT_METHODS, billingCurrencies, countriesInPack } from '@/lib/regionalPacks/packData';
import { PACK_CODES, type PackCode } from '@/lib/regionalPacks/packTypes';
import { listPacks, normalizeVerticalId } from '@/lib/voicePlatform';

type LogRow = { id: string; action: string; target_id: string | null; created_at: string };
const card = 'rounded-xl border border-border bg-bg-secondary p-5 shadow-sm';
const row = 'flex items-center justify-between gap-3 border-b border-border py-3 text-sm last:border-0';
const STALE_DAYS = 180;
const FA_PACKS: Record<PackCode, { name: string; tax: string; summary: string }> = {
  US: { name: 'ایالات متحده', tax: 'مالیات بر فروش', summary: 'دلار آمریکا، پرداخت ACH، اعتبارسنجی تلفن و کد پستی، تعطیلات فدرال و ابزارهای CCPA و CAN-SPAM. مالیات فروش از موتور مالیات فعلی شما می‌آید.' },
  CA: { name: 'کانادا', tax: 'GST / HST / PST / QST', summary: 'دلار کانادا، برداشت خودکار (PAD)، مالیات بر اساس استان، کد پستی، قوانین رضایت CASL و مهلت‌های PIPEDA و قانون ۲۵ کبک.' },
  GB: { name: 'بریتانیا', tax: 'VAT', summary: 'پوند، برداشت مستقیم Bacs، مالیات بر ارزش افزوده با بررسی شماره‌ی VAT، کد پستی، تعطیلات رسمی و ابزارهای UK GDPR و PECR.' },
  EU: { name: 'اتحادیه‌ی اروپا', tax: 'VAT', summary: 'هر ۲۷ کشور عضو: VAT شامل reverse charge، یورو و ارزهای محلی، برداشت مستقیم SEPA، قوانین تلفن و کد پستی، ابزارهای GDPR و تعطیلات ملی.' },
  AU: { name: 'استرالیا', tax: 'GST', summary: 'دلار استرالیا، برداشت مستقیم BECS، مالیات GST با بررسی شماره‌ی ABN، کد پستی و تعطیلات بر اساس ایالت و ابزارهای Privacy Act و Spam Act.' },
};

export function IndustryRegionPacksPage() {
  const { user, isOwner, teamMember, permissions, profile } = useAuth();
  const { toast } = useToast();
  const { i18n } = useTranslation();
  const isFa = i18n?.language?.startsWith('fa') ?? false;
  const tr = (en: string, fa: string) => (isFa ? fa : en);
  const packName = (c: PackCode) => (isFa ? FA_PACKS[c].name : PACKS[c].name);
  const { packs, status, error, reload, toggle, isEnabled } = useRegionalPacks();
  const ownerId = isOwner ? user?.id : teamMember?.account_owner_id;
  const canManage = isOwner || permissions.can_edit_business_profile;

  const [region, setRegion] = useState<PackCode>('US');
  const [industry, setIndustry] = useState<string | null>(null);
  const [industryError, setIndustryError] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ code: PackCode; was: boolean }[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [logError, setLogError] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);

  useEffect(() => {
    if (!ownerId) return;
    let alive = true;
    void (async () => {
      const { data, error: err } = await supabase.from('business_profile').select('vertical_id').eq('user_id', ownerId).maybeSingle();
      if (!alive) return;
      setIndustryError(!!err);
      if (!err) setIndustry(normalizeVerticalId(data?.vertical_id));
    })();
    return () => { alive = false; };
  }, [ownerId]);

  // audit_log is readable by the account owner only.
  const loadLog = useCallback(async () => {
    if (!isOwner || !ownerId) return;
    const { data, error: err } = await supabase.from('audit_log').select('id, action, target_id, created_at')
      .eq('user_id', ownerId).in('action', ['regional_pack.enabled', 'regional_pack.disabled'])
      .order('created_at', { ascending: false }).limit(10);
    setLogError(!!err);
    if (!err) setLog((data ?? []) as LogRow[]);
  }, [isOwner, ownerId]);
  useEffect(() => { void loadLog(); }, [loadLog]);

  const change = async (code: PackCode, enabled: boolean, record: boolean) => {
    setBusy(true);
    try {
      await toggle(code, enabled);
      setHistory((h) => (record ? [...h, { code, was: !enabled }] : h.slice(0, -1)));
      toast(tr(`${PACKS[code].name} pack ${enabled ? 'applied' : 'removed'}.`, `بسته‌ی ${FA_PACKS[code].name} ${enabled ? 'اعمال' : 'حذف'} شد.`), 'success');
      await loadLog();
    } catch (e) {
      toast(e instanceof Error ? e.message : tr('Something went wrong.', 'خطایی رخ داد.'), 'error');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const pack = PACKS[region];
  const on = isEnabled(region);
  const last = history[history.length - 1];
  const locked = busy || !canManage || !online;
  const stale = Date.now() - Date.parse(pack.dataVerifiedAt) > STALE_DAYS * 864e5;
  const methods = [...new Set(countriesInPack(region).flatMap((c) => c.paymentMethods).map((m) => PAYMENT_METHODS[m].scheme ?? 'Card'))];
  const details: [string, string][] = [
    [tr('Tax', 'مالیات'), isFa ? FA_PACKS[region].tax : pack.taxLabel],
    [tr('Currencies', 'ارزها'), billingCurrencies([region]).join(', ')],
    [tr('Payments', 'روش پرداخت'), methods.join(', ')],
    [tr('Countries', 'تعداد کشور'), String(pack.countries.length)],
    [tr('Data checked', 'تاریخ بررسی داده'), pack.dataVerifiedAt],
  ];
  const warning = !online ? tr('You are offline. Changes are disabled.', 'آفلاین هستید. تغییرات غیرفعال است.')
    : !canManage ? tr('You can view packs. Applying them needs the “edit business profile” permission.', 'می‌توانید بسته‌ها را ببینید. اعمال آن‌ها به دسترسی «ویرایش پروفایل کسب‌وکار» نیاز دارد.')
    : stale ? tr(`Rules for ${pack.name} were checked over ${STALE_DAYS} days ago. Review them before use.`, `قوانین ${packName(region)} بیش از ${STALE_DAYS} روز پیش بررسی شده‌اند. پیش از استفاده بازبینی کنید.`) : null;

  return (
    <DashboardLayout activeLabel="Industry Packs">
      <div dir={isFa ? 'rtl' : 'ltr'} className="mx-auto max-w-5xl">
        <header className="mb-6">
          <h1 className="text-xl font-semibold text-text-primary">{tr('Industry & regional packs', 'بسته‌های صنعت و منطقه')}</h1>
          {profile?.company_name && <p className="mt-1 text-sm text-text-secondary">{profile.company_name}</p>}
        </header>

        {warning && <p role="status" className="mb-4 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning">{warning}</p>}

        {status === 'loading' ? <SkeletonCardList count={3} /> : status === 'error' ? (
          <div role="alert" className={card}>
            <h2 className="font-semibold text-text-primary">{tr('Packs did not load', 'بسته‌ها بارگذاری نشدند')}</h2>
            <p className="my-2 text-sm text-text-secondary">{error} {tr('Your data is unchanged.', 'داده‌های شما تغییری نکرده است.')}</p>
            <Button onClick={() => void reload()}>{tr('Retry', 'تلاش دوباره')}</Button>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-8">
            <div className={card}>
              <label htmlFor="pack-region" className="mb-1 block text-xs font-medium text-text-secondary">{tr('Region', 'منطقه')}</label>
              <select id="pack-region" value={region} disabled={busy}
                onChange={(e) => { setRegion(e.target.value as PackCode); setConfirming(false); }}
                className="min-h-[44px] w-full rounded-lg border border-border bg-bg-primary px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent">
                {PACK_CODES.map((c) => <option key={c} value={c}>{packName(c)}{packs.includes(c) ? tr(' (on)', ' (فعال)') : ''}</option>)}
              </select>
              <h2 className="mb-1 mt-4 text-xs font-medium text-text-secondary">{tr('Industry', 'صنعت')}</h2>
              {industryError && <p role="alert" className="text-sm text-danger">{tr('Could not load your industry.', 'صنعت شما بارگذاری نشد.')}</p>}
              <ul className="space-y-1">
                {listPacks().map((p) => (
                  <li key={p.id} className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 text-sm ${p.id === industry ? 'border-accent/40 bg-accent/10 font-semibold text-accent' : 'border-transparent text-text-primary'}`}>
                    {isFa && p.id === 'home_services' ? 'خدمات منزل' : p.label}
                    {p.id === industry && <span className="rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-xs font-medium text-success">{tr('In use', 'در حال استفاده')}</span>}
                  </li>
                ))}
              </ul>
            </div>

            <section aria-labelledby="pack-title" className={card}>
              <h2 id="pack-title" className="font-display text-3xl leading-tight text-text-primary">{packName(region)} {on ? tr('is active', 'فعال است') : tr('is ready', 'آماده است')}</h2>
              <p className="mt-2 text-sm text-text-secondary">{isFa ? FA_PACKS[region].summary : pack.summary}</p>
              <dl className="my-4">
                {details.map(([k, v]) => <div key={k} className={row}><dt className="font-semibold text-text-primary">{k}</dt><dd className="text-end text-text-secondary">{v}</dd></div>)}
              </dl>
              {confirming ? (
                <div>
                  <p className="mb-2 text-sm text-text-secondary">{on ? tr('Remove this pack? Existing records are not changed.', 'این بسته حذف شود؟ رکوردهای موجود تغییر نمی‌کنند.') : tr('Apply this pack to your account?', 'این بسته روی حساب شما اعمال شود؟')}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button loading={busy} disabled={locked} onClick={() => void change(region, !on, true)}>{tr('Confirm', 'تأیید')}</Button>
                    <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>{tr('Cancel', 'انصراف')}</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button variant={on ? 'secondary' : 'primary'} disabled={locked} onClick={() => setConfirming(true)}>{on ? tr('Remove pack', 'حذف بسته') : tr('Apply pack', 'اعمال بسته')}</Button>
                  <Button variant="secondary" disabled={locked || !last} onClick={() => last && void change(last.code, last.was, false)}>{tr('Roll back last change', 'بازگشت آخرین تغییر')}</Button>
                </div>
              )}
              <p className="mt-4 text-xs text-text-secondary">
                {tr('Reference data, not tax or legal advice.', 'داده‌ی مرجع است و مشاوره‌ی مالیاتی یا حقوقی نیست.')}{' '}<Link to="/dashboard/settings/regional-packs" className="font-semibold text-accent underline">{tr('Tax, calendar and privacy settings', 'تنظیمات مالیات، تقویم و حریم خصوصی')}</Link>
              </p>
            </section>
          </div>
        )}

        {isOwner && (
          <section aria-labelledby="pack-log" className={`${card} mt-5`}>
            <h2 id="pack-log" className="font-semibold text-text-primary">{tr('Change log', 'گزارش تغییرها')}</h2>
            {logError ? <p role="alert" className="mt-2 text-sm text-danger">{tr('Could not load the change log.', 'گزارش تغییرها بارگذاری نشد.')}</p>
              : log.length === 0 ? <p className="mt-2 text-sm text-text-secondary">{tr('No changes yet.', 'هنوز تغییری نیست.')}</p>
              : log.map((l) => (
                <div key={l.id} className={row}>
                  <span className="text-text-primary">{PACKS[l.target_id as PackCode] ? packName(l.target_id as PackCode) : l.target_id} {l.action.endsWith('.enabled') ? tr('applied', 'اعمال شد') : tr('removed', 'حذف شد')}</span>
                  <time dateTime={l.created_at} className="tabular-nums text-text-secondary">{formatDateTime(l.created_at, { dateStyle: 'medium', timeStyle: 'short' }, i18n?.language)}</time>
                </div>
              ))}
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
