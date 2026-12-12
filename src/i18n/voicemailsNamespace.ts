/* `voicemails` i18n namespace. All nine app languages ship; English is the fallback. */
import i18n from '@/i18n';
import ar from '@/locales/ar/voicemails.json';
import de from '@/locales/de/voicemails.json';
import en from '@/locales/en/voicemails.json';
import es from '@/locales/es/voicemails.json';
import fa from '@/locales/fa/voicemails.json';
import fr from '@/locales/fr/voicemails.json';
import hi from '@/locales/hi/voicemails.json';
import ja from '@/locales/ja/voicemails.json';
import zh from '@/locales/zh/voicemails.json';

export const VOICEMAILS_NS = 'voicemails';

for (const [lng, res] of [['en', en], ['fa', fa], ['ar', ar], ['de', de], ['es', es], ['fr', fr], ['hi', hi], ['ja', ja], ['zh', zh]] as const) {
  if (!i18n.hasResourceBundle(lng, VOICEMAILS_NS)) i18n.addResourceBundle(lng, VOICEMAILS_NS, res, true, true);
}
