import { describe, expect, it } from 'vitest';
import { handleTurn, type TurnDeps } from '../../supabase/functions/_shared/chat-widget-ai/turn';

describe('chat widget price gate', () => {
  const ask = async (text: string) => {
    const deps: TurnDeps = {
      loadAccount: async () => ({ ownerId: 'o', allowedDomains: [], businessName: 'Acme', mode: 'rag', brief: 'Tune-up costs $89.', rules: [], dailyCap: 5 }),
      counts: async () => ({ session: 0, ip: 0 }),
      reserve: async () => 'ok',
      refund: async () => {},
      recentTurns: async () => [],
      retrieve: async () => ({ tier: 'confident', passages: [{ title: 'Prices', text: 'Tune-up $89.' }] }),
      generate: async () => ({ text, provider: 'gemini', model: 'm', latencyMs: 1 }),
      saveTurn: async () => 't1',
      recordGap: async () => {},
    };
    const res = await handleTurn(deps, {
      key: `cw_${'a'.repeat(32)}`, host: 'a.com', session: '123e4567-e89b-42d3-a456-426614174000', message: 'how much is a tune-up', ipHash: 'i',
    });
    return res.body.status;
  };
  it('sends a grounded price and holds an invented one', async () => {
    expect(await ask('A tune-up is $89.')).toBe('answered');
    expect(await ask('A tune-up is $59.')).toBe('handoff');
  });
});
