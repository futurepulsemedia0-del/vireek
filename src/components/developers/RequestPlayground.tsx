import { useState } from 'react';

/** Offline preview of one request and its sample response. Nothing is sent over the network. */
export function RequestPlayground({ request, response }: { request: string; response: string }) {
  const [sent, setSent] = useState(false);
  return (
    <div dir="ltr" className="mt-4 overflow-hidden rounded-2xl border border-border shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <span className="text-sm text-text-secondary" role="status">{sent ? 'Sample response' : 'Request preview'}</span>
        <button type="button" onClick={() => setSent(!sent)} className="focus-ring rounded-lg bg-text-primary px-4 py-1.5 text-sm font-semibold text-bg-primary">
          {sent ? 'Show request' : 'Show sample response'}
        </button>
      </div>
      <pre tabIndex={0} className="focus-ring min-h-[18rem] overflow-auto bg-bg-secondary p-4 font-mono text-[13px] leading-6 text-text-primary">
        <code>{sent ? response : request}</code>
      </pre>
    </div>
  );
}
