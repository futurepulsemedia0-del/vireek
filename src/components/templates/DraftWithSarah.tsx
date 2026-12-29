import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { TEMPLATE_VARIABLES, type TemplateDraft } from '@/lib/messageTemplates';

interface Props {
  draft: TemplateDraft;
  disabled: boolean;
  onAccept: (changes: Pick<TemplateDraft, 'subject' | 'body'>) => void;
}

/** Suggests wording in the business's brand voice. Nothing changes until the person accepts it. */
export function DraftWithSarah({ draft, disabled, onAccept }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ key: string; subject: string; body: string } | null>(null);
  // A suggestion is only offered for the event, channel and language it was written for.
  const key = `${draft.event_key}|${draft.channel}|${draft.language}`;
  const suggestion = result?.key === key ? result : null;

  const generate = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    const { data, error: failed } = await supabase.functions.invoke('message-template-draft', {
      body: { event_key: draft.event_key, channel: draft.channel, language: draft.language, variables: TEMPLATE_VARIABLES.map((v) => v.key) },
    });
    setBusy(false);
    if (failed || typeof data?.body !== 'string') setError('Sarah could not write a draft right now. Try again shortly.');
    else setResult({ key, subject: data.subject ?? '', body: data.body });
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={generate}
        disabled={disabled || busy || !draft.event_key}
        className="focus-ring inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-text-primary hover:border-accent/50 disabled:opacity-50"
      >
        <Sparkles size={16} className="text-accent" aria-hidden="true" />
        {busy ? 'Writing…' : 'Draft with Sarah'}
      </button>
      {!draft.event_key && <p className="text-xs text-text-secondary">Choose a journey event first.</p>}
      <div aria-live="polite">
        {error && <p className="text-sm text-danger">{error}</p>}
        {suggestion && !disabled && (
          <div className="space-y-2 rounded-2xl border border-border bg-bg-secondary p-4">
            {suggestion.subject && <p dir="auto" className="text-sm font-semibold text-text-primary">{suggestion.subject}</p>}
            <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-text-primary">{suggestion.body}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => { onAccept({ subject: suggestion.subject, body: suggestion.body }); setResult(null); }} className="focus-ring min-h-[40px] rounded-xl border border-accent bg-accent/10 px-4 text-sm font-semibold text-accent">
                Use this draft
              </button>
              <button type="button" onClick={() => setResult(null)} className="focus-ring min-h-[40px] rounded-xl px-4 text-sm text-text-secondary">
                Discard
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
