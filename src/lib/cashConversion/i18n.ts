// Registers the `cashConversion` namespace. English is the fallback for languages without their own file.
import i18n from '@/i18n';
import en from '@/locales/en/cashConversion.json';
import fa from '@/locales/fa/cashConversion.json';

export const CASH_CONVERSION_NS = 'cashConversion';

i18n.addResourceBundle('en', CASH_CONVERSION_NS, en, true, true);
i18n.addResourceBundle('fa', CASH_CONVERSION_NS, fa, true, true);
