import { describe, expect, it } from 'vitest';
import { previewReply } from '@/lib/replyPreview';

describe('previewReply', () => {
  it('returns nothing for blank text', () => {
    expect(previewReply('  ')).toBeNull();
  });

  it('flags opt-out words', () => {
    expect(previewReply('stop')?.optOut).toBe(true);
  });

  it('reads whole-word confirmations only', () => {
    expect(previewReply('Yes!')?.confirmation).toBe('yes');
    expect(previewReply('yes but later')?.confirmation).toBeNull();
  });
});
