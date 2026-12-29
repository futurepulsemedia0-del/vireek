/** Journey coverage per event, channel and language. Pure logic over real template rows. */
import { CHANNELS, TEMPLATE_EVENTS, TEMPLATE_LANGUAGES, type MessageTemplate, type TemplateChannel, type TemplateLanguage } from '@/lib/messageTemplates';

export type CoverageState = 'ready' | 'in_progress' | 'missing';

export function buildJourney(list: readonly MessageTemplate[]) {
  const live = list.filter((t) => t.status !== 'archived');
  // Only languages this account really writes in, so nobody is warned about languages they never use.
  const used = TEMPLATE_LANGUAGES.filter((l) => l === 'en' || live.some((t) => t.language === l));
  const stages = TEMPLATE_EVENTS.map((event) => {
    const templates = live.filter((t) => t.event_key === event.key);
    const coverage = {} as Record<TemplateChannel, CoverageState>;
    for (const channel of CHANNELS) {
      const own = templates.filter((t) => t.channel === channel);
      coverage[channel] = own.some((t) => t.status === 'approved') ? 'ready' : own.length ? 'in_progress' : 'missing';
    }
    const missingLanguages: TemplateLanguage[] = used.filter((l) => !templates.some((t) => t.language === l && t.status === 'approved'));
    return { ...event, templates, coverage, missingLanguages };
  });
  return { stages, unassigned: live.filter((t) => !t.event_key) };
}
