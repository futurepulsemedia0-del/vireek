/* `accountHealth` i18n namespace. English is bundled (fallback); Persian ships too; any other language falls back to English. */
import i18n from '@/i18n';
import en from '@/locales/en/accountHealth.json';
import fa from '@/locales/fa/accountHealth.json';

export const ACCOUNT_HEALTH_NS = 'accountHealth';

for (const [lng, res] of [['en', en], ['fa', fa]] as const) {
  if (!i18n.hasResourceBundle(lng, ACCOUNT_HEALTH_NS)) i18n.addResourceBundle(lng, ACCOUNT_HEALTH_NS, res, true, true);
}
