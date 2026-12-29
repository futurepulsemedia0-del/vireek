import { useTranslation } from 'react-i18next';

const en = {
  steps: ['Problem', 'Options', 'Price and financing', 'Warranty and proof', 'Choose and sign'],
  stepsLabel: 'Presentation steps', back: 'Back', next: 'Next',
  problemTitle: 'What we found', noEquipment: 'No equipment is recorded for this home yet.', years: 'years old', ageUnknown: 'Install date not recorded',
  warranty: 'Warranty', noWarranty: 'This option lists no warranty.', chooseFirst: 'Choose an option first.',
  promise: 'No pressure. No fake deadlines. Every option with its price.',
  prepare: 'Visit prep', customer: 'Customer', equipment: 'Equipment', history: 'History', callNote: 'Appointment note', noNote: 'No note on this appointment.',
  keyPoints: 'Key points', noPoints: 'Nothing flagged from the records.', noHistory: 'No earlier visits on record.',
  afterStart: 'Equipment and history appear after a presentation is started for this appointment.',
  loadError: 'Could not load the home records.', loading: 'Loading', close: 'Close',
  pastLife: 'is past its expected lifespan', outOfWarranty: 'is out of warranty', fromTech: 'Sent by a technician', noPhone: 'No phone number on file', notScheduled: 'Visit is not scheduled yet',
  closingRate: 'Closing rate', noClosed: 'No closed deals yet', wonOf: 'won of closed', openDeals: 'Open deals', forecast: 'Weighted forecast (estimated)', noForecast: 'Add amounts and stages to see a forecast.',
  board: 'Pipeline board', idle: 'No update in 14+ days', daysShort: 'd', showAll: 'Show all', showLess: 'Show fewer', emptyStage: 'No open deals', untitledAmount: 'No amount',
  whyLose: 'Why we lose', noLosses: 'No lost presentations yet.', lossError: 'Could not load loss reasons.', retry: 'Retry', other: 'Other', noReason: 'No reason recorded',
  sellers: 'Seller coaching view',
  followUp: 'Customer needs time: follow up on day 3 and 7', followUpDone: 'Follow-up tasks created for day 3 and day 7.', followUpExists: 'Follow-up tasks already exist.', followUpFail: 'Could not create the follow-up tasks.',
  priceChanged: 'The price changed during this presentation', priceFromTo: 'Show the customer before signing', recordFail: 'The fair-sale checks could not be saved.',
  choose: 'Choose this option', notToday: 'Not today', exit: 'Exit', preparedFor: 'Prepared for', mainReason: 'Main reason',
  checks: ['I showed every option with its price', 'I said it is fine to take time to decide', 'I explained the right to cancel', 'I used no countdown or “today only” pressure', 'The price I showed matches the written estimate'],
  promiseTitle: 'Fair-sale promise', confirmAll: 'Confirm all of these to choose an option.',
  seller: 'Seller', allSellers: 'All sellers', forecastRange: 'Forecast, commit to best case (estimated)', rating: 'Customer satisfaction', reviews: 'reviews', noRatings: 'No customer ratings on sold jobs yet.',
  suggestions: 'Suggestions from the records', sellerOnly: 'For the seller only. Check anything important.', why: 'Why am I seeing this?',
  sayAge: 'Say the equipment age out loud.', bothOwners: 'Ask whether anyone else decides, and invite them.', showEvery: 'Show every option, lowest price first.', whyAll: 'Fair-sale promise', whyOwners: 'Every visit',
};

const fa: typeof en = {
  steps: ['مشکل', 'گزینه‌ها', 'قیمت و تأمین مالی', 'گارانتی و شواهد', 'انتخاب و امضا'],
  stepsLabel: 'مراحل ارائه', back: 'قبلی', next: 'بعدی',
  problemTitle: 'آنچه پیدا کردیم', noEquipment: 'هنوز تجهیزاتی برای این خانه ثبت نشده است.', years: 'ساله', ageUnknown: 'تاریخ نصب ثبت نشده',
  warranty: 'گارانتی', noWarranty: 'برای این گزینه گارانتی ثبت نشده است.', chooseFirst: 'ابتدا یک گزینه انتخاب کنید.',
  promise: 'بدون فشار. بدون مهلت ساختگی. هر گزینه با قیمت خودش.',
  prepare: 'آماده‌سازی ویزیت', customer: 'مشتری', equipment: 'تجهیزات', history: 'تاریخچه', callNote: 'یادداشت قرار', noNote: 'این قرار یادداشتی ندارد.',
  keyPoints: 'نکات کلیدی', noPoints: 'موردی در سوابق علامت نخورده است.', noHistory: 'ویزیت قبلی ثبت نشده است.',
  afterStart: 'تجهیزات و تاریخچه پس از شروع ارائه برای این قرار نمایش داده می‌شود.',
  loadError: 'سوابق خانه بارگذاری نشد.', loading: 'در حال بارگذاری', close: 'بستن',
  pastLife: 'از عمر مورد انتظار گذشته است', outOfWarranty: 'خارج از گارانتی است', fromTech: 'ارسال‌شده توسط تکنسین', noPhone: 'شماره تلفنی ثبت نشده', notScheduled: 'زمان ویزیت هنوز تعیین نشده',
  closingRate: 'نرخ بسته‌شدن', noClosed: 'هنوز فرصتی بسته نشده', wonOf: 'برده از بسته‌شده‌ها', openDeals: 'فرصت‌های باز', forecast: 'پیش‌بینی وزنی (تخمینی)', noForecast: 'برای دیدن پیش‌بینی، مبلغ و مرحله را وارد کنید.',
  board: 'برد پایپ‌لاین', idle: 'بدون به‌روزرسانی ۱۴ روز یا بیشتر', daysShort: 'روز', showAll: 'نمایش همه', showLess: 'نمایش کمتر', emptyStage: 'فرصت بازی نیست', untitledAmount: 'بدون مبلغ',
  whyLose: 'چرا می‌بازیم', noLosses: 'هنوز ارائه‌ی ازدست‌رفته‌ای ندارید.', lossError: 'دلایل باخت بارگذاری نشد.', retry: 'تلاش دوباره', other: 'سایر', noReason: 'دلیلی ثبت نشده',
  sellers: 'نمای آموزشی فروشنده‌ها',
  followUp: 'مشتری وقت می‌خواهد: پیگیری روز ۳ و ۷', followUpDone: 'کار پیگیری برای روز ۳ و ۷ ساخته شد.', followUpExists: 'کار پیگیری از قبل ساخته شده است.', followUpFail: 'کار پیگیری ساخته نشد.',
  priceChanged: 'قیمت وسط ارائه تغییر کرد', priceFromTo: 'پیش از امضا به مشتری نشان دهید', recordFail: 'موارد فروش منصفانه ذخیره نشد.',
  choose: 'انتخاب این گزینه', notToday: 'امروز نه', exit: 'خروج', preparedFor: 'آماده‌شده برای', mainReason: 'دلیل اصلی',
  checks: ['همه‌ی گزینه‌ها را با قیمت نشان دادم', 'گفتم می‌تواند برای تصمیم وقت بگیرد', 'حق لغو را توضیح دادم', 'از شمارش معکوس یا فشار «فقط امروز» استفاده نکردم', 'قیمتی که نشان دادم با برآورد کتبی یکی است'],
  promiseTitle: 'قول فروش منصفانه', confirmAll: 'برای انتخاب گزینه همه‌ی موارد را تأیید کنید.',
  seller: 'فروشنده', allSellers: 'همه‌ی فروشنده‌ها', forecastRange: 'پیش‌بینی، از قطعی تا بهترین حالت (تخمینی)', rating: 'رضایت مشتری', reviews: 'نظر', noRatings: 'هنوز امتیازی برای کارهای فروخته‌شده ثبت نشده.',
  suggestions: 'پیشنهادها بر اساس سوابق', sellerOnly: 'فقط برای فروشنده. موارد مهم را بررسی کنید.', why: 'چرا این را می‌بینم؟',
  sayAge: 'عمر دستگاه را صریح بگویید.', bothOwners: 'بپرسید آیا کس دیگری هم تصمیم می‌گیرد و دعوتش کنید.', showEvery: 'همه‌ی گزینه‌ها را از ارزان‌ترین نشان دهید.', whyAll: 'قول فروش منصفانه', whyOwners: 'هر ویزیت',
};

export function useSalesCopy() {
  const { i18n } = useTranslation();
  const language = i18n.language || 'en';
  const isFa = language.startsWith('fa');
  return { copy: isFa ? fa : en, language, isFa };
}
