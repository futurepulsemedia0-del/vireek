// supabase/functions/_shared/dlp/replyStream.ts
//
// Glue between a streaming model reply and the DLP filter, kept pure so it can be tested without the AI runtime.
// ai-core/index.ts feeds it the (already rehydrated) text pieces and forwards what it lets through.

import { createStreamFilter, applyPolicy } from './scanner.ts';
import type { DlpOutcome, DlpPolicy, DlpSummary } from './policy.ts';

export interface ReplyStreamer {
  /** Feed a piece of the reply. Calls onDelta with whatever is safe to show now. */
  push(text: string): void;
  /** End of reply: releases the held-back tail (scanned). Call once. */
  finish(): void;
  /** What to return / persist for the whole reply (same treatment as what was streamed). */
  finalText(full: string): string;
  summary(): DlpSummary;
  outcome(): DlpOutcome;
  aborted(): boolean;
}

export function createReplyStreamer(policy: DlpPolicy | null | undefined, onDelta: (text: string) => void, blockedNotice: string): ReplyStreamer {
  const filter = createStreamFilter(policy, 'ai');
  let aborted = false;

  const handle = (r: { forward: string; abort: boolean }) => {
    if (r.forward) onDelta(r.forward);
    if (r.abort && !aborted) {
      aborted = true;
      onDelta(blockedNotice); // already-sent text cannot be recalled; tell the reader why the reply stops
    }
  };

  return {
    push(text) {
      if (aborted || !text) return;
      handle(filter.push(text));
    },
    finish() {
      if (aborted) return;
      handle(filter.flush());
    },
    finalText(full) {
      const r = applyPolicy(full, policy, 'ai');
      return r.outcome === 'blocked' ? blockedNotice : r.value;
    },
    summary: () => filter.summary(),
    outcome: () => filter.outcome(),
    aborted: () => aborted,
  };
}
