import { useState } from 'react';
import { previewReply } from '@/lib/replyPreview';

export function ReplyTester() {
  const [text, setText] = useState('');
  const result = previewReply(text);
  const lines = !result
    ? []
    : [
        result.optOut ? 'Opt-out: this number is added to the do-not-contact records.' : 'Not recognised as an opt-out keyword.',
        result.confirmation
          ? `If an arrival question is open for this number, it is recorded as “${result.confirmation}” and handling stops there.`
          : '',
        result.route === 'incident'
          ? 'Looks like a service problem: it is saved to the inbox and checked by incident handling.'
          : 'Saved to the SMS inbox, then passed to auto-reply if you have it set up.',
      ].filter(Boolean);

  return (
    <section aria-labelledby="reply-heading" className="max-w-2xl rounded-2xl border border-border bg-bg-secondary p-4">
      <h2 id="reply-heading" className="font-semibold text-text-primary">What happens when a customer replies?</h2>
      <label className="mt-3 block text-sm font-medium text-text-primary">
        Customer’s text
        <input
          dir="auto"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          className="focus-ring mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-bg-primary px-3 text-sm text-text-primary"
        />
      </label>
      <ul aria-live="polite" className="mt-3 space-y-2 text-sm text-text-primary">
        {lines.map((line) => (
          <li key={line} className="rounded-xl bg-bg-tertiary px-3 py-2">{line}</li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-text-secondary">
        A preview only: nothing is sent or saved. Technician safety check-ins and free-form opt-outs such as “please don’t text me” are handled on the server and are not simulated here.
      </p>
    </section>
  );
}
