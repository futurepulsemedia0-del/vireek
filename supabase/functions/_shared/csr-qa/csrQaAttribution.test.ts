import { describe, it, expect } from 'vitest';
import { scoreHumanCall } from './qa.ts';

const ctx = { recordingNoticeRequired: true };

describe('human CSR QA: who is being scored', () => {
  it('never scores an AI-only call as a person', () => {
    const r = scoreHumanCall('AI: Thanks for calling, this is Sam. Can I book a visit?\nUser: Yes, that is what I need.', ctx);
    expect(r).toMatchObject({ reviewable: false, overall: null, skipReason: 'no_human_dialogue' });
  });
  it('scores only the turns after the handoff and keeps whole-transcript indices', () => {
    const r = scoreHumanCall(
      'AI: I guarantee this call may be recorded.\nUser: How much is it? I am upset.\nAI: Let me transfer you.\nAgent: Hello, this is Dana. What is the problem with your unit?\nUser: It is not working and I need you to look at it.',
      ctx,
    );
    expect(r.reviewable).toBe(true);
    expect(r.scores.price_handling).toBeNull();
    expect(r.scores.empathy).toBeNull();
    expect(r.scores.compliance).toBe(100);
    expect(r.coaching).not.toContain('avoid_guarantees');
    expect(r.clips.every((c) => c.startTurn >= 3)).toBe(true);
  });
  it('skips a non-English call instead of scoring it low', () => {
    const r = scoreHumanCall('Agent: Gracias por llamar, le habla Ana. ¿Le agendo una visita?\nCaller: Sí, por favor.', ctx);
    expect(r).toMatchObject({ reviewable: false, skipReason: 'unsupported_language' });
  });
});
