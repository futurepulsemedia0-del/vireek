// src/components/portal/PortalLinkForm.tsx
import { useState, type FormEvent } from 'react';
import { securePortalPath } from '@/lib/portalLink';
import { pt } from '@/lib/portalI18n';

export function PortalLinkForm() {
  const [link, setLink] = useState('');
  const [failed, setFailed] = useState(false);

  const open = (e: FormEvent) => {
    e.preventDefault();
    const path = securePortalPath(link);
    if (path) window.location.assign(path);
    else setFailed(true);
  };

  return (
    <>
      <form onSubmit={open} noValidate className="mt-12 flex max-w-md items-center gap-3 border-b-2 border-current pb-2 text-text-primary">
        <input aria-label={pt('Paste your link')} aria-invalid={failed} aria-describedby="link-help" dir="ltr" type="url" autoComplete="off"
          spellCheck={false} value={link} onChange={(e) => { setLink(e.target.value); setFailed(false); }} placeholder={pt('Paste your link')}
          className="min-h-touch min-w-0 flex-1 bg-transparent text-lg text-text-primary" />
        <button type="submit" className="min-h-touch whitespace-nowrap rounded-lg bg-accent-fill px-6 font-medium text-on-accent hover:opacity-90">{pt('Open link')}</button>
      </form>
      <p id="link-help" role="status" className="mt-3 text-sm text-text-secondary">
        {pt(failed ? 'That is not a complete portal link. Copy it again from your message.' : 'It is in the text or email from your service provider.')}
      </p>
    </>
  );
}
