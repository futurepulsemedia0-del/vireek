import i18n from '@/lib/i18n';

export const MONEY_FRONT_NS = 'moneyFront';

const en = {
  title: 'Money front', lead: 'What customers owe you, and who to contact first.',
  outstanding: 'Outstanding', overdue: 'Overdue', collected: 'Payments recorded, last 30 days',
  aging: 'Filter by age', all: 'All', current: 'Not yet due', d30: '1–30 days', d60: '31–60 days', d90: '61–90 days', d90plus: 'Over 90 days',
  search: 'Search customer or invoice number', late: '{{days}} days late', open: 'Open invoice', call: 'Call', email: 'Email',
  empty: 'No open balances. Sent invoices that still need payment appear here.', noMatch: 'No invoices match this filter.',
  error: 'Balances did not load. Check your connection and try again.', retry: 'Try again', loading: 'Loading balances',
  denied: 'You need billing permission to see this page. Ask the account owner.', more: 'Show more',
};
const fa: typeof en = {
  title: 'جلوی پول', lead: 'طلب شما از مشتریان، و این‌که اول با چه کسی تماس بگیرید.',
  outstanding: 'مانده‌ی طلب', overdue: 'سررسیدگذشته', collected: 'پرداخت‌های ثبت‌شده در ۳۰ روز اخیر',
  aging: 'فیلتر بر اساس سن بدهی', all: 'همه', current: 'هنوز سررسید نشده', d30: '۱ تا ۳۰ روز', d60: '۳۱ تا ۶۰ روز', d90: '۶۱ تا ۹۰ روز', d90plus: 'بیش از ۹۰ روز',
  search: 'جست‌وجوی مشتری یا شماره‌ی فاکتور', late: '{{days}} روز تأخیر', open: 'باز کردن فاکتور', call: 'تماس', email: 'ایمیل',
  empty: 'هیچ مانده‌ی بازی نیست. فاکتورهای ارسال‌شده‌ی پرداخت‌نشده این‌جا دیده می‌شوند.', noMatch: 'فاکتوری با این فیلتر پیدا نشد.',
  error: 'مانده‌ها بارگذاری نشد. اتصال را بررسی و دوباره تلاش کنید.', retry: 'تلاش دوباره', loading: 'در حال بارگذاری مانده‌ها',
  denied: 'برای دیدن این صفحه دسترسی صورت‌حساب لازم است. از مالک حساب بخواهید.', more: 'نمایش بیشتر',
};

i18n.addResourceBundle('en', MONEY_FRONT_NS, en, true, true);
i18n.addResourceBundle('fa', MONEY_FRONT_NS, fa, true, true);
