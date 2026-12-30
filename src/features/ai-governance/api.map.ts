import type { Autonomy } from '@/lib/agentActions';
import type { Level } from './types';

const TO_LEVEL: Record<Autonomy, Level> = { suggest: 'suggest', require_approval: 'ask', auto_notify: 'auto' };
const TO_AUTONOMY: Record<Level, Autonomy> = { suggest: 'suggest', ask: 'require_approval', auto: 'auto_notify' };
export const toLevel = (a: Autonomy): Level => TO_LEVEL[a];
export const toAutonomy = (l: Level): Autonomy => TO_AUTONOMY[l];

/** `sms.send_message` -> `Sms · Send message`. Registry slugs are technical identifiers, not translated. */
export const actionLabel = (slug: string): string =>
  slug.split('.').map((part) => {
    const s = part.replace(/_/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }).join(' · ');
