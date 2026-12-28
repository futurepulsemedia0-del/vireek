import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/customerViews.json';
import fa from '@/locales/fa/customerViews.json';

const NS = 'customerViews';
i18n.addResourceBundle('en', NS, en, true, true);
i18n.addResourceBundle('fa', NS, fa, true, true);

export function useCustomerViewsT() {
  return useTranslation(NS);
}
