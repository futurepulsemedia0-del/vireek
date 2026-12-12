/* `csrDesk` i18n namespace. English is bundled (fallback); other languages fall back to English (S4 policy in locales.config.ts). */
import i18n from '@/i18n';
import en from '@/locales/en/csrDesk.json';

export const CSR_DESK_NS = 'csrDesk';

if (!i18n.hasResourceBundle('en', CSR_DESK_NS)) i18n.addResourceBundle('en', CSR_DESK_NS, en, true, true);
