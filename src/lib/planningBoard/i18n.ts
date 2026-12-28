// Registers the `planningBoard` namespace. English is the fallback for other languages.
import i18n from '@/i18n';
import en from '@/locales/en/planningBoard.json';
import fa from '@/locales/fa/planningBoard.json';

export const PLANNING_NS = 'planningBoard';

i18n.addResourceBundle('en', PLANNING_NS, en, true, true);
i18n.addResourceBundle('fa', PLANNING_NS, fa, true, true);
