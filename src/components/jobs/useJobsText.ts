import { useTranslation } from 'react-i18next';

const FA: Record<string, string> = {
  'Edit service': 'ویرایش خدمت', Save: 'ذخیره', Cancel: 'انصراف', 'Could not save. Reload and try again.': 'ذخیره نشد. صفحه را تازه کنید و دوباره امتحان کنید.',
  Board: 'برد', List: 'فهرست', Ledger: 'دفتر کارها', Report: 'گزارش',
  "Everything Vireek has flagged for your account.": "همه مواردی که Vireek برای حساب شما علامت زده است.",
  "Mark all as read": "همه را خوانده‌شده کن",
  "All types": "همه انواع",
  "You'll see emergency calls, usage alerts, AI insights, and job updates here as they happen.": "تماس‌های اضطراری، هشدارها و به‌روزرسانی کارها اینجا نمایش داده می‌شوند.",
  "Notifications": "اعلان‌ها",
  "Unread": "خوانده‌نشده",
  "Couldn't load notifications.": "اعلان‌ها بارگذاری نشدند.",
  "Retry": "تلاش دوباره",
  "No matching notifications": "اعلان منطبقی نیست",
  "No notifications yet": "هنوز اعلانی ندارید",
  "Loading…": "در حال بارگذاری…",
  "Load more": "بیشتر",
  "Emergency call": "تماس اضطراری",
  "Usage alert": "هشدار مصرف",
  "AI insight": "بینش هوش مصنوعی",
  "Job update": "به‌روزرسانی کار",
  "Estimate activity": "فعالیت برآورد",
  "System": "سیستم",
  "New lead": "سرنخ جدید",
  "Missed call": "تماس ازدست‌رفته",
  "Warranty alert": "هشدار گارانتی",
  "Mention": "اشاره",
  "Thread reply": "پاسخ گفت‌وگو",
  'Snooze 1 hour': 'یک ساعت بعد', 'Could not snooze that notification.': 'تعویق اعلان انجام نشد.',
  Regional: 'منطقه‌ای', Push: 'اعلان فوری', 'Daily briefing': 'خلاصه روزانه', 'Call summaries': 'خلاصه تماس‌ها', 'Settings sections': 'بخش‌های تنظیمات',
  All: 'همه', Today: 'امروز', Yesterday: 'دیروز', Unassigned: 'بدون تکنسین', Unpaid: 'پرداخت‌نشده',
  Customer: 'مشتری', Status: 'وضعیت', Scheduled: 'زمان‌بندی', Amount: 'مبلغ', Technician: 'تکنسین',
  Comfortable: 'راحت', Compact: 'فشرده', Export: 'خروجی', Select: 'انتخاب', Service: 'خدمت', Phone: 'تلفن',
  Address: 'آدرس', Invoice: 'فاکتور', Duration: 'مدت', 'Not scheduled': 'زمان‌بندی نشده', 'Not specified': 'نامشخص',
  'Open job': 'باز کردن کار', Close: 'بستن', 'No jobs in this view.': 'کاری در این نما نیست.',
  'J / K move · X select · Space preview · Enter open': 'J / K حرکت · X انتخاب · Space پیش‌نمایش · Enter باز کردن',
  '30 days': '۳۰ روز', '90 days': '۹۰ روز', 'All time': 'همه زمان‌ها', jobs: 'کار', completed: 'تکمیل‌شده',
  'By status': 'بر اساس وضعیت', 'By technician': 'بر اساس تکنسین', 'Top services': 'خدمات پرتکرار',
  'Invoice amounts': 'مبالغ فاکتور', 'No data in this period.': 'در این بازه داده‌ای نیست.',
  scheduled: 'زمان‌بندی‌شده', 'en route': 'در راه', 'in progress': 'در حال انجام', cancelled: 'لغوشده',
  'no show': 'عدم حضور', 'on hold': 'متوقف', 'not sent': 'ارسال نشده', sent: 'ارسال شده', paid: 'پرداخت شده',
};

/** Text, locale and direction for the jobs views; unknown strings stay as written. */
export function useJobsText() {
  const { i18n } = useTranslation();
  const fa = i18n.language?.startsWith('fa') ?? false;
  return {
    tr: (text: string) => (fa ? FA[text] ?? text : text),
    locale: fa ? 'fa-IR' : undefined,
    dir: fa ? ('rtl' as const) : ('ltr' as const),
  };
}
