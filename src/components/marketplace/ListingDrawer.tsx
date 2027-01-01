import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { Integration } from '@/lib/integrations';
import { BrandMark } from './BrandMark';

const heading = 'mt-8 text-lg font-semibold text-text-primary';

export function ListingDrawer({ app, onClose }: { app: Integration; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    if (el && !el.open) {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="listing-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-y-0 left-auto right-0 m-0 h-full max-h-none w-full max-w-xl overflow-y-auto bg-bg-primary p-0 text-text-primary backdrop:bg-black/50"
    >
      <div className="p-6 sm:p-8">
        <div className="flex items-center justify-between">
          <BrandMark slug={app.slug} name={app.name} />
          <button type="button" onClick={onClose} aria-label="Close" className="focus-ring rounded-lg border border-border p-3">
            <X className="icon-md" aria-hidden="true" />
          </button>
        </div>
        <h2 id="listing-title" className="mt-5 font-display text-4xl">{app.name}</h2>
        <p className="mt-1 text-sm text-text-secondary">
          {app.category}{app.status === 'live' ? ', Available' : ''}
        </p>
        <p className="mt-5 leading-7">{app.summary}</p>

        <h3 className={heading}>What it does</h3>
        <ul className="mt-3 list-disc space-y-2 pl-5 leading-7 text-text-secondary">
          {app.capabilities.map((c) => <li key={c}>{c}</li>)}
        </ul>

        <h3 className={heading}>How to connect</h3>
        <ol className="mt-3">
          {app.steps.map((s, i) => (
            <li key={s.title} className="border-t border-border py-3">
              <p className="font-semibold">{i + 1}. {s.title}</p>
              <p className="mt-1 text-sm leading-6 text-text-secondary">{s.detail}</p>
            </li>
          ))}
        </ol>

        <h3 className={heading}>Questions</h3>
        {app.faq.map((f) => (
          <details key={f.q} className="border-t border-border py-3">
            <summary className="focus-ring cursor-pointer font-medium">{f.q}</summary>
            <p className="mt-2 text-sm leading-6 text-text-secondary">{f.a}</p>
          </details>
        ))}
      </div>
    </dialog>
  );
}
