import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** English is the key; a missing entry falls back to English. */
export const FA: Record<string, string> = {
  'Licenses': 'مجوزها', 'Technician passport': 'گذرنامهٔ تکنسین', 'Customer trust': 'اعتماد مشتری', 'Identity merges': 'ادغام هویت', 'Verification': 'تأیید', 'Consent & sharing': 'رضایت و اشتراک',
  'Every check names its source and date': 'هر بررسی منبع و تاریخ خود را دارد', 'Numbers come from real job outcomes': 'اعداد از نتیجهٔ کارهای واقعی می‌آیند',
  'What customers have earned': 'آنچه مشتریان به دست آورده‌اند', 'Possible duplicates to review': 'تکراری‌های احتمالی برای بررسی', 'Ask the source, not the person': 'از منبع بپرسید، نه از شخص', 'Who can see what': 'چه کسی چه چیزی را می‌بیند',
  'This section could not load.': 'این بخش بارگذاری نشد.', 'Retry': 'تلاش دوباره', 'Credential': 'مدرک', 'Technician': 'تکنسین', 'Issuer': 'صادرکننده', 'Expires': 'انقضا', 'Expired': 'منقضی', 'No licenses on file yet.': 'هنوز مجوزی ثبت نشده است.',
  'Jobs': 'کارها', 'First-time fix': 'رفع در بار اول', 'Rating': 'امتیاز', 'Certifications': 'گواهی‌ها', 'No technicians yet.': 'هنوز تکنسینی نیست.',
  'All': 'همه', 'High trust': 'اعتماد بالا', 'Stable': 'پایدار', 'Search customers': 'جستجوی مشتری', 'Customer': 'مشتری', 'Score': 'امتیاز', 'Standing': 'وضعیت', 'No matching customers.': 'مشتری منطبقی نیست.', 'Open Trust Bank (history and events)': 'بانک اعتماد (تاریخچه و رویدادها)',
  'Never use this to refuse emergency service.': 'هرگز برای رد خدمت اضطراری استفاده نشود.',
  'Records': 'رکوردها', 'Evidence': 'شواهد', 'Confidence': 'اطمینان', 'No duplicates found.': 'تکراری پیدا نشد.', 'Review': 'بررسی', 'Review and merge': 'همهٔ موارد و بازگردانی', 'A person reviews every merge.': 'هر ادغام را یک انسان بررسی می‌کند.',
  'Check': 'بررسی', 'Status': 'وضعیت', 'Checked': 'زمان بررسی', 'No verification checks yet.': 'هنوز بررسی‌ای نیست.', 'No technicians to verify yet.': 'تکنسینی برای تأیید نیست.', 'Request a verification': 'درخواست تأیید',
  'Fields to share': 'فیلدهای قابل اشتراک', 'Saving fewer fields can revoke links already issued.': 'ذخیرهٔ فیلدهای کمتر ممکن است لینک‌های قبلی را باطل کند.', 'Save consent': 'ذخیرهٔ رضایت', 'Create link': 'ساخت لینک', '7 days': '۷ روز', '30 days': '۳۰ روز',
  'Shared with link': 'اشتراک با لینک', 'No links issued yet.': 'هنوز لینکی ساخته نشده است.', 'Revoke': 'لغو', 'Confirm revoke': 'تأیید لغو', 'Consent saved.': 'رضایت ذخیره شد.', 'Link created.': 'لینک ساخته شد.', 'Link revoked.': 'لینک لغو شد.', 'Your account is not linked to a technician.': 'حساب شما به تکنسینی متصل نیست.',
  'Verification is already running': 'تأیید در حال اجراست',
  'Verification requested.': 'درخواست تأیید ثبت شد.',
  'Request failed.': 'درخواست ناموفق بود.',
  'Issuing state': 'ایالت صادرکننده',
  'Verify': 'تأیید',
  'No license or policy to verify.': 'مجوز یا بیمه‌ای برای تأیید نیست.',
  'Background checks and manual review': 'بررسی سوابق و بازبینی دستی',
  'Event': 'رویداد',
  'Subject': 'موضوع',
  'Time': 'زمان',
  'No events yet.': 'هنوز رویدادی نیست.',
  'Consent granted': 'رضایت داده شد',
  'Consent revoked': 'رضایت لغو شد',
  'Link revoked': 'لینک لغو شد',
  'Link created': 'لینک ساخته شد',
  'technician': 'تکنسین',
  'contractor': 'پیمانکار',
  'Verified jobs': 'کارهای تأییدشده',
  'Job outcomes': 'نتیجهٔ کارها',
  'License checks': 'بررسی مجوزها',
  'Phone': 'تلفن',
  'Email': 'ایمیل',
  'Address': 'نشانی',
  'Same phone': 'تلفن یکسان',
  'Same email': 'ایمیل یکسان',
  'Same address': 'نشانی یکسان',
  'high': 'بالا',
  'medium': 'متوسط',
  'valid': 'معتبر',
  'expired': 'منقضی',
  'revoked': 'لغوشده',
  'license': 'مجوز',
  'insurance': 'بیمه',
  'background': 'سوابق',
  'pending': 'در انتظار',
  'verified primary': 'تأیید از منبع اصلی',
  'verified document': 'تأیید از سند',
  'needs review': 'نیازمند بازبینی',
  'adverse': 'نامطلوب',
  'error': 'خطا',
  'Keys: G then 1–6, / to search': 'کلیدها: G سپس ۱ تا ۶، و / برای جستجو',
};

export function useT() {
  const { i18n } = useTranslation();
  const fa = i18n.language?.startsWith('fa') ?? false;
  return { t: (s: string) => (fa ? FA[s] ?? s : s), fa };
}

/** "G" then 1..n picks a tab; "/" focuses search. Ignored while typing. */
export function useHubKeys(ids: string[], go: (id: string) => void) {
  const armed = useRef(0);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input,select,textarea,[contenteditable],[role=dialog]')) return;
      if (e.code === 'KeyG') { armed.current = Date.now(); return; }
      if (e.key === '/') { const s = document.querySelector<HTMLInputElement>('[data-hub-search]'); if (s) { e.preventDefault(); s.focus(); } return; }
      const n = Number(e.key);
      if (Date.now() - armed.current < 1200 && ids[n - 1]) go(ids[n - 1]);
      armed.current = 0;
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [ids, go]);
}

export const Orb = () => (
  <svg width="40" height="40" viewBox="0 0 44 44" aria-hidden="true" className="shrink-0 text-accent">
    <circle cx="22" cy="22" r="17" fill="none" stroke="currentColor" strokeOpacity=".3" strokeWidth="2" />
    <circle cx="22" cy="22" r="17" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="28 79" className="origin-center animate-[spin_9s_linear_infinite] motion-reduce:animate-none" />
    <circle cx="22" cy="22" r="7" fill="currentColor" />
  </svg>
);

export function Bar({ parts }: { parts: { label: string; value: number }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return null;
  const tone = ['bg-success', 'bg-accent', 'bg-text-secondary', 'bg-border'];
  return <div role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(', ')} className="flex h-3 overflow-hidden rounded-md">
    {parts.map((p, i) => <span key={p.label} title={`${p.label}: ${p.value}`} className={tone[i % tone.length]} style={{ width: `${(p.value / total) * 100}%` }} />)}
  </div>;
}
