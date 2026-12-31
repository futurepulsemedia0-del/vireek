// Self-registering "sarahStudio" namespace (same pattern as sarahHub): no central i18n file changes.
import i18n from 'i18next';
import en from '@/locales/en/sarahStudio.json';
import fa from '@/locales/fa/sarahStudio.json';

export const STUDIO_NS = 'sarahStudio';

function register(): void {
  if (!i18n.hasResourceBundle('en', STUDIO_NS)) i18n.addResourceBundle('en', STUDIO_NS, en, true, true);
  if (!i18n.hasResourceBundle('fa', STUDIO_NS)) i18n.addResourceBundle('fa', STUDIO_NS, fa, true, true);
}

if (i18n.isInitialized) register();
else i18n.on('initialized', register);
