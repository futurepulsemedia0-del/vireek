import { useState } from 'react';
import type { Lead } from '@/lib/supabase';

export function FollowUpDraft({ lead }: { lead: Lead }) {
  const firstName = lead.name.trim().split(/\s+/)[0] ?? '';
  const subject = `Following up on your ${lead.service_interested ?? 'service'} quote`;
  const [body, setBody] = useState(
    `Hi ${firstName},\n\nI wanted to check whether you have any questions about the quote we sent you. Just reply to this email and we will help.\n\nThank you`,
  );

  if (!lead.email) return <p className="text-xs text-text-secondary">No email on file</p>;

  const href = `mailto:${encodeURIComponent(lead.email).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <details className="text-xs">
      <summary className="focus-ring cursor-pointer">Review email draft</summary>
      <textarea
        aria-label={`Follow-up message to ${lead.name}`}
        rows={6}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className="focus-ring mt-2 w-full rounded-xl border border-border bg-bg-primary p-2 text-text-primary"
      />
      <a href={href} className="focus-ring mt-1 inline-block rounded-xl border border-border px-3 py-1.5">
        Open in email app
      </a>
    </details>
  );
}
