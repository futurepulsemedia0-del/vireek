import { describe, expect, it } from 'vitest';
import { findReplyViolations } from '../../supabase/functions/_shared/autoReply/decision';

const ctx = { groundingText: 'Tune-up: $89. After-hours fee $50.', allowedUrls: [] as string[] };
describe('auto-reply amount gate', () => {
  it('still holds a wrong symbol amount and accepts a grounded one', () => {
    expect(findReplyViolations('A tune-up is $95.', ctx)).toContain('ungrounded_amount');
    expect(findReplyViolations('A tune-up is $89.', ctx)).not.toContain('ungrounded_amount');
  });
  it('now also holds amounts written as words or with a code prefix', () => {
    expect(findReplyViolations('A tune-up is ninety five dollars.', ctx)).toContain('ungrounded_amount');
    expect(findReplyViolations('A tune-up is USD 95.', ctx)).toContain('ungrounded_amount');
    expect(findReplyViolations('A tune-up is eighty-nine dollars.', ctx)).not.toContain('ungrounded_amount');
  });
});
