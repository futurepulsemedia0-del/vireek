import { useTranslation } from 'react-i18next';

const en = {
  title: 'Staff Console', search: 'Search company, email or account ID', atRisk: 'Needs attention', results: 'Results',
  noMatch: 'No account matches. Try the email or account ID.', pick: 'Choose an account from the list.',
  health: 'Health', flags: 'Flags', billing: 'Billing', cases: 'Cases', audit: 'Audit',
  impersonate: 'Sign in as customer', staffTarget: 'Staff accounts cannot be impersonated.',
  load: 'Loading…', error: 'Couldn’t load this section. Your other data is safe.', retry: 'Retry',
  offline: 'You’re offline. The data below may be out of date.', truncated: 'Only the newest accounts are listed.',
  timeline: 'Last 72 hours', timelineNote: 'Recent calls and staff access.', quiet: 'No calls or staff access in the last 72 hours.',
  call: 'Call', emergency: 'Emergency call', ai: 'Sarah may be wrong; check important items.',
  flag: 'Flag', state: 'State', reach: 'Tenants', enable: 'Enable', disable: 'Disable', noFlags: 'No feature flags yet.',
  impact: 'Impact preview', impactLine: 'Tenants: {a} now → {b} after ({c} newly exposed, of {d}).',
  reason: 'Reason (required, at least 10 characters)', apply: 'Apply change', cancel: 'Cancel', undo: 'Undo',
  applied: 'Change applied.', requested: 'This flag needs a second approver. The request was sent.',
  kill: 'Global kill switches', stop: 'Stop', resume: 'Request resume', stopped: 'Stopped', running: 'Running',
  pending: 'Waiting for a second staff member', approve: 'Approve', reject: 'Reject', done: 'Saved.',
  plan: 'Plan', subscription: 'Subscription', dunning: 'Dunning stage', minutes: 'Minutes this month',
  noCases: 'No tickets for this account.', openInbox: 'Open support inbox',
};
export type ConsoleStrings = typeof en;

const fa: ConsoleStrings = {
  title: 'کنسول Staff', search: 'نام شرکت، ایمیل یا شناسه‌ی حساب', atRisk: 'نیازمند توجه', results: 'نتایج',
  noMatch: 'حسابی پیدا نشد. ایمیل یا شناسه را امتحان کنید.', pick: 'یک حساب را از فهرست انتخاب کنید.',
  health: 'سلامت', flags: 'Flagها', billing: 'صورتحساب', cases: 'پرونده‌ها', audit: 'ممیزی',
  impersonate: 'ورود به‌جای مشتری', staffTarget: 'ورود به حساب کارکنان ممکن نیست.',
  load: 'در حال بارگذاری…', error: 'این بخش بارگذاری نشد. بقیه‌ی داده‌ها سالم‌اند.', retry: 'تلاش دوباره',
  offline: 'آفلاین هستید. داده‌ها ممکن است قدیمی باشند.', truncated: 'فقط جدیدترین حساب‌ها فهرست شده‌اند.',
  timeline: '۷۲ ساعت اخیر', timelineNote: 'تماس‌های اخیر و دسترسی کارکنان.', quiet: 'در ۷۲ ساعت اخیر تماس یا دسترسی ثبت نشده است.',
  call: 'تماس', emergency: 'تماس اضطراری', ai: 'Sarah ممکن است اشتباه کند؛ موارد مهم را بررسی کنید.',
  flag: 'Flag', state: 'وضعیت', reach: 'مشتریان', enable: 'فعال‌کردن', disable: 'غیرفعال‌کردن', noFlags: 'هنوز Flag وجود ندارد.',
  impact: 'پیش‌نمایش اثر', impactLine: 'مشتریان: اکنون {a} ← پس از تغییر {b} ({c} مورد جدید، از {d}).',
  reason: 'دلیل (اجباری، حداقل ۱۰ نویسه)', apply: 'اعمال تغییر', cancel: 'انصراف', undo: 'بازگردانی',
  applied: 'تغییر اعمال شد.', requested: 'این Flag به تأیید نفر دوم نیاز دارد. درخواست ثبت شد.',
  kill: 'Kill switchهای سراسری', stop: 'توقف', resume: 'درخواست ازسرگیری', stopped: 'متوقف', running: 'فعال',
  pending: 'در انتظار کارمند دوم', approve: 'تأیید', reject: 'رد', done: 'ذخیره شد.',
  plan: 'طرح', subscription: 'اشتراک', dunning: 'مرحله‌ی پیگیری پرداخت', minutes: 'دقیقه‌های این ماه',
  noCases: 'برای این حساب تیکتی نیست.', openInbox: 'صندوق پشتیبانی',
};

export function useConsoleStrings(): ConsoleStrings {
  const { i18n } = useTranslation();
  return i18n.language?.startsWith('fa') ? fa : en;
}
