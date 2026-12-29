/** Previews how sms-webhook treats a text reply, using the same pure functions the server imports. */
import { classifySymptom } from '../../supabase/functions/_shared/mass-incident/core';
import { STOP_WORDS } from '../../supabase/functions/_shared/messaging/optOut';
import { parseConfirmationReply } from '../../supabase/functions/_shared/results-plan/confirmation';

export interface ReplyPreview {
  optOut: boolean;
  confirmation: 'yes' | 'no' | null;
  route: 'incident' | 'inbox';
}

export function previewReply(text: string): ReplyPreview | null {
  const body = text.trim();
  if (!body) return null;
  const answer = parseConfirmationReply(body);
  const stopExact = STOP_WORDS.has(body.toUpperCase());
  return {
    optOut: stopExact || answer === 'stop',
    confirmation: answer === 'yes' || answer === 'no' ? answer : null,
    route: !stopExact && classifySymptom(body).symptomClass !== 'other' ? 'incident' : 'inbox',
  };
}
