import { describe, expect, it } from 'vitest';
import type { MessageTemplate } from '@/lib/messageTemplates';
import { buildJourney } from '@/lib/templateJourney';

const row = (patch: Partial<MessageTemplate>) =>
  ({ id: 'x', event_key: 'booking_confirm', language: 'en', channel: 'sms', status: 'approved', ...patch }) as MessageTemplate;

describe('buildJourney', () => {
  it('lists 12 events, all missing when empty', () => {
    const { stages } = buildJourney([]);
    expect(stages).toHaveLength(12);
    expect(stages[0].coverage).toEqual({ sms: 'missing', email: 'missing' });
  });

  it('reports a language gap only for languages in use', () => {
    const { stages } = buildJourney([row({}), row({ language: 'fa', status: 'draft' })]);
    expect(stages[0].missingLanguages).toEqual(['fa']);
  });

  it('separates unassigned and ignores archived', () => {
    const { stages, unassigned } = buildJourney([row({ event_key: null }), row({ status: 'archived' })]);
    expect(unassigned).toHaveLength(1);
    expect(stages[0].templates).toHaveLength(0);
  });
});
