/* `voicemails` i18n namespace. TODO(owner): restore the ar/de/es/fr/hi/ja/zh files; English is the fallback. */
import i18n from '@/i18n';
import en from '@/locales/en/voicemails.json';
import fa from '@/locales/fa/voicemails.json';

export const VOICEMAILS_NS = 'voicemails';

for (const [lng, res] of [['en', en], ['fa', fa]] as const) {
  if (!i18n.hasResourceBundle(lng, VOICEMAILS_NS)) i18n.addResourceBundle(lng, VOICEMAILS_NS, res, true, true);
}
