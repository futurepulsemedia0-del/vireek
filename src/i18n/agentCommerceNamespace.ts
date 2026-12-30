/* `agentCommerce` i18n namespace. English is the fallback; Persian ships too. */
import i18n from '@/i18n';
import en from '@/locales/en/agentCommerce.json';
import fa from '@/locales/fa/agentCommerce.json';

export const AGENT_COMMERCE_NS = 'agentCommerce';

for (const [lng, res] of [['en', en], ['fa', fa]] as const) {
  if (!i18n.hasResourceBundle(lng, AGENT_COMMERCE_NS)) i18n.addResourceBundle(lng, AGENT_COMMERCE_NS, res, true, true);
}
