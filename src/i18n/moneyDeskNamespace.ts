import i18n from '@/i18n';

export const MONEY_DESK_NS = 'moneyDesk';

const en = {
  tabs: { desk: 'Cash desk', invoices: 'Invoices', radar: 'Aging radar', payouts: 'Payouts', disputes: 'Disputes & refunds', financing: 'Financing' },
  lead: { desk: 'Which money to chase or record today', invoices: 'Search, filter and open any invoice', radar: 'How old is the money you are owed', payouts: 'What reached the bank', disputes: 'Evidence, deadlines and money effect', financing: 'Monthly payment options on large invoices' },
  status: { draft: 'Draft', sent: 'Sent', viewed: 'Viewed', partial: 'Partially paid', overdue: 'Overdue', paid: 'Paid', refunded: 'Refunded', void: 'Void' },
  method: { cash: 'Cash', check: 'Check', card: 'Card', bank_transfer: 'Bank transfer', other: 'Other' },
  bucket: { current: 'Not yet due', d30: '1–30 days', d60: '31–60 days', d90: '61–90 days', d90plus: 'Over 90 days' },
  myJobs: 'My jobs', location: 'Location', technician: 'Technician', statement: 'Statements',
  installment: { scheduled: 'Scheduled', processing: 'Processing', requires_action: 'Needs customer action', failed: 'Failed', paid: 'Paid', waived: 'Waived', canceled: 'Canceled', pending_settlement: 'Settling' },
  newInvoice: 'New invoice', back: 'Back to list', loading: 'Loading', retry: 'Try again', error: 'This did not load. Check your connection and try again.',
  denied: 'You need billing permission to see this page. Ask the account owner.', close: 'Close', cancel: 'Cancel', confirm: 'Confirm', failed: 'That did not work. Try again.',
  openActions: 'Open actions', worth: 'worth {{amount}}', remind: 'Remind', record: 'Record payment', call: 'Call', refund: 'Refund', writeOff: 'Void invoice', sendInvoice: 'Send invoice', preview: 'Download PDF', customerPage: 'Customer page', plan: 'Payment plan', promise: 'Record promise',
  late: '{{days}} days past due', due: 'Due {{date}}', promised: 'Promised {{date}}', reminded: 'Email sent to {{to}}', recorded: 'Payment recorded', refunded: 'Refund recorded', voided: 'Invoice voided', saved: 'Saved', copied: 'CSV copied',
  next: 'Suggested next', nextCall: 'Call {{name}}: {{days}} days past due', nextRemind: 'Email {{name}} a reminder', nextWhy: 'This is the oldest open balance.', nothing: 'Nothing to chase right now.',
  stuck: 'Where invoices sit', drafts: 'Drafts', sentNotViewed: 'Sent, not viewed', viewedNotPaid: 'Viewed, not paid', overdue: 'Overdue', disputed: 'Disputed', keys: 'J / K move, Enter runs the action', measured: 'Amounts are measured from your invoices.',
  search: 'Search invoice, customer or job', count: '{{n}} invoices', saveView: 'Save this view', viewName: 'Name this view', removeView: 'Remove view {{name}}', savedViews: 'Saved views', copyCsv: 'Copy as CSV', columns: 'Columns', comfortable: 'Comfortable', compact: 'Compact', density: 'Row density', sortHint: 'Shift+click a header to add a second sort.',
  customer: 'Customer', statusCol: 'Status', dueCol: 'Due', phone: 'Phone', email: 'Email', balance: 'Balance', selected: '{{n}} selected', remindSelected: 'Send reminders', selectAll: 'Select all shown', selectRow: 'Select {{name}}', noMatch: 'No invoices match.',
  bulkTitle: 'Send {{n}} reminders?', bulkBody: 'Each customer with an email address and an open balance gets one reminder email.', bulkDone: '{{ok}} sent, {{bad}} not sent', suggested: 'Review suggested reminders',
  invoice: 'Invoice', of: 'of {{amount}}', stages: 'Where is it stuck?', stageCreated: 'Invoice created', stageSent: 'Sent', stageViewed: 'Viewed', stagePaid: 'Paid', waiting: 'open for {{days}} days', notYet: 'not yet',
  payments: 'Payments', noPayments: 'No payments yet.', date: 'Date', methodCol: 'Method', amount: 'Amount', lines: 'Lines', tax: 'Tax', history: 'History', notFound: 'Invoice not found.',
  promiseTitle: 'Record a payment promise', promiseAmount: 'Promised amount', promiseDate: 'Promised date', promiseInvalid: 'Enter an amount up to the balance and a date from today on.',
  next30: 'Next 30 days', estimated: 'Estimated', estimateNote: 'Range based on how invoices of the same age were paid in your history ({{n}} cases). Not a promise.', estimatePartial: '{{amount}} is left out: not enough history for that age.', estimateNone: 'Not enough payment history for an estimate yet. It needs at least {{n}} comparable invoices per age group.',
  outstanding: 'Outstanding', change: '30 days ago: {{then}}. Change: {{change}}', invoicesN: '{{n}} invoices', owes: 'Who owes in {{bucket}}', daysLate: 'Days late', risk: 'Risk', low: 'Low', medium: 'Medium', high: 'High', nextStep: 'Suggested next step', stepPromise: 'Check the promised payment', stepRemind: 'Send a reminder', stepCall: 'Call the customer', stepWait: 'Wait for the due date',
  byMethod: 'Last 30 days by method', instant: 'Instant payouts', noPayouts: 'No instant payouts yet.', managePayouts: 'Open payments', arrival: 'Arrives', fee: 'Fee', total: 'Total',
  noDisputes: 'No disputes.', respondBy: 'Respond by {{date}}', refunds: 'Refunds', noRefunds: 'No refunds yet.', reason: 'Reason', reference: 'Customer / invoice', detail: 'Status / reason', newRefund: 'Refund a card payment', pickPayment: 'Choose a payment', noRefundable: 'No refundable card payments.', refundable: '{{amount}} refundable',
  applications: 'Applications', noOffers: 'No financing offers yet.', term: 'Term', months: '{{n}} months', monthly: '/ month', customerSees: 'Latest offer with terms', openFinancing: 'Open Financing Center',
};

const fa: typeof en = {
  tabs: { desk: 'میز نقدی', invoices: 'فاکتورها', radar: 'رادار سن بدهی', payouts: 'واریزها', disputes: 'اختلاف و استرداد', financing: 'اقساط' },
  lead: { desk: 'امروز کدام پول را پیگیری یا ثبت کنید', invoices: 'هر فاکتور را جست‌وجو، فیلتر و باز کنید', radar: 'طلب شما چند وقت مانده است', payouts: 'چه چیزی به بانک رسیده', disputes: 'مدارک، مهلت و اثر مالی', financing: 'پرداخت ماهانه برای فاکتورهای بزرگ' },
  status: { draft: 'پیش‌نویس', sent: 'ارسال‌شده', viewed: 'دیده‌شده', partial: 'پرداخت ناقص', overdue: 'معوق', paid: 'پرداخت‌شده', refunded: 'مستردشده', void: 'باطل‌شده' },
  method: { cash: 'نقد', check: 'چک', card: 'کارت', bank_transfer: 'انتقال بانکی', other: 'سایر' },
  bucket: { current: 'سررسید نشده', d30: '۱ تا ۳۰ روز', d60: '۳۱ تا ۶۰ روز', d90: '۶۱ تا ۹۰ روز', d90plus: 'بیش از ۹۰ روز' },
  myJobs: 'کارهای من', location: 'محل', technician: 'تکنسین', statement: 'صورت‌حساب‌ها',
  installment: { scheduled: 'زمان‌بندی‌شده', processing: 'در حال پردازش', requires_action: 'نیازمند اقدام مشتری', failed: 'ناموفق', paid: 'پرداخت‌شده', waived: 'بخشیده‌شده', canceled: 'لغوشده', pending_settlement: 'در حال تسویه' },
  newInvoice: 'فاکتور جدید', back: 'بازگشت به فهرست', loading: 'در حال بارگذاری', retry: 'تلاش دوباره', error: 'بارگذاری نشد. اتصال را بررسی و دوباره تلاش کنید.',
  denied: 'برای دیدن این صفحه دسترسی صورت‌حساب لازم است. از مالک حساب بخواهید.', close: 'بستن', cancel: 'انصراف', confirm: 'تأیید', failed: 'انجام نشد. دوباره تلاش کنید.',
  openActions: 'کارهای باز', worth: 'به ارزش {{amount}}', remind: 'یادآوری', record: 'ثبت پرداخت', call: 'تماس', refund: 'استرداد', writeOff: 'ابطال فاکتور', sendInvoice: 'ارسال فاکتور', preview: 'دانلود PDF', customerPage: 'صفحه‌ی مشتری', plan: 'برنامه‌ی اقساط', promise: 'ثبت قول پرداخت',
  late: '{{days}} روز از سررسید گذشته', due: 'سررسید {{date}}', promised: 'قول پرداخت {{date}}', reminded: 'ایمیل به {{to}} ارسال شد', recorded: 'پرداخت ثبت شد', refunded: 'استرداد ثبت شد', voided: 'فاکتور باطل شد', saved: 'ذخیره شد', copied: 'CSV کپی شد',
  next: 'پیشنهاد بعدی', nextCall: 'با {{name}} تماس بگیرید: {{days}} روز تأخیر', nextRemind: 'برای {{name}} یادآوری بفرستید', nextWhy: 'این قدیمی‌ترین مانده‌ی باز است.', nothing: 'فعلاً چیزی برای پیگیری نیست.',
  stuck: 'فاکتورها کجا مانده‌اند', drafts: 'پیش‌نویس', sentNotViewed: 'ارسال‌شده، دیده‌نشده', viewedNotPaid: 'دیده‌شده، پرداخت‌نشده', overdue: 'معوق', disputed: 'مورد اختلاف', keys: 'J / K جابه‌جایی، Enter اجرای کار', measured: 'مبالغ از فاکتورهای خودتان محاسبه شده‌اند.',
  search: 'جست‌وجوی فاکتور، مشتری یا کار', count: '{{n}} فاکتور', saveView: 'ذخیره‌ی این نما', viewName: 'نام این نما', removeView: 'حذف نمای {{name}}', savedViews: 'نماهای ذخیره‌شده', copyCsv: 'کپی CSV', columns: 'ستون‌ها', comfortable: 'راحت', compact: 'فشرده', density: 'تراکم سطرها', sortHint: 'برای مرتب‌سازی دوم، Shift را نگه دارید و روی سرستون بزنید.',
  customer: 'مشتری', statusCol: 'وضعیت', dueCol: 'سررسید', phone: 'تلفن', email: 'ایمیل', balance: 'مانده', selected: '{{n}} انتخاب‌شده', remindSelected: 'ارسال یادآوری', selectAll: 'انتخاب همه‌ی موارد', selectRow: 'انتخاب {{name}}', noMatch: 'فاکتوری پیدا نشد.',
  bulkTitle: '{{n}} یادآوری ارسال شود؟', bulkBody: 'هر مشتری که ایمیل و مانده‌ی باز دارد یک ایمیل یادآوری دریافت می‌کند.', bulkDone: '{{ok}} ارسال شد، {{bad}} ارسال نشد', suggested: 'بازبینی یادآوری‌های پیشنهادی',
  invoice: 'فاکتور', of: 'از {{amount}}', stages: 'کجا گیر کرده است؟', stageCreated: 'ایجاد فاکتور', stageSent: 'ارسال', stageViewed: 'مشاهده', stagePaid: 'پرداخت', waiting: '{{days}} روز باز مانده', notYet: 'هنوز نه',
  payments: 'پرداخت‌ها', noPayments: 'هنوز پرداختی ثبت نشده.', date: 'تاریخ', methodCol: 'روش', amount: 'مبلغ', lines: 'اقلام', tax: 'مالیات', history: 'تاریخچه', notFound: 'فاکتور پیدا نشد.',
  promiseTitle: 'ثبت قول پرداخت', promiseAmount: 'مبلغ قول‌داده‌شده', promiseDate: 'تاریخ قول', promiseInvalid: 'مبلغی تا سقف مانده و تاریخی از امروز به بعد وارد کنید.',
  next30: '۳۰ روز آینده', estimated: 'برآوردی', estimateNote: 'بازه بر اساس سابقه‌ی پرداخت فاکتورهای هم‌سن خودتان است ({{n}} مورد). تضمین نیست.', estimatePartial: '{{amount}} کنار گذاشته شده: سابقه‌ی آن گروه سنی کافی نیست.', estimateNone: 'هنوز سابقه‌ی پرداخت برای برآورد کافی نیست. هر گروه سنی دست‌کم {{n}} فاکتور مشابه لازم دارد.',
  outstanding: 'مانده‌ی طلب', change: '۳۰ روز پیش: {{then}}. تغییر: {{change}}', invoicesN: '{{n}} فاکتور', owes: 'بدهکاران گروه {{bucket}}', daysLate: 'روز تأخیر', risk: 'ریسک', low: 'کم', medium: 'متوسط', high: 'زیاد', nextStep: 'قدم پیشنهادی', stepPromise: 'پیگیری قول پرداخت', stepRemind: 'ارسال یادآوری', stepCall: 'تماس با مشتری', stepWait: 'تا سررسید صبر کنید',
  byMethod: '۳۰ روز اخیر بر اساس روش', instant: 'واریزهای فوری', noPayouts: 'هنوز واریز فوری ندارید.', managePayouts: 'باز کردن پرداخت‌ها', arrival: 'زمان رسیدن', fee: 'کارمزد', total: 'جمع',
  noDisputes: 'اختلافی وجود ندارد.', respondBy: 'مهلت پاسخ {{date}}', refunds: 'استردادها', noRefunds: 'هنوز استردادی نیست.', reason: 'دلیل', reference: 'مشتری / فاکتور', detail: 'وضعیت / دلیل', newRefund: 'استرداد پرداخت کارتی', pickPayment: 'یک پرداخت انتخاب کنید', noRefundable: 'پرداخت کارتی قابل استردادی نیست.', refundable: '{{amount}} قابل استرداد',
  applications: 'درخواست‌ها', noOffers: 'هنوز پیشنهاد اقساطی ندارید.', term: 'مدت', months: '{{n}} ماه', monthly: '/ ماه', customerSees: 'آخرین پیشنهاد دارای شرایط', openFinancing: 'باز کردن مرکز تأمین مالی',
};

i18n.addResourceBundle('en', MONEY_DESK_NS, en, true, true);
i18n.addResourceBundle('fa', MONEY_DESK_NS, fa, true, true);
