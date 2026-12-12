import { useCallback, useEffect, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { Button } from '@/components/ui/Button';
import { SealedText } from '@/components/trust-pack/SealedContent';
import { useAutopilotT } from '@/i18n/autopilotNamespace';
import { supabase } from '@/lib/supabase';
import type { CsrQaReview } from '@/lib/voiceAutopilot';
import { evidenceTurns } from '../../../supabase/functions/_shared/csr-qa/qa';

const MAX_TURNS_PER_CLIP = 6;

/** The exact words behind each score. Reads the call under the viewer's own RLS. */
export function CsrQaEvidence({ callId, clips }: { callId: string; clips: CsrQaReview['clips'] }) {
  const { t } = useAutopilotT();
  const [transcript, setTranscript] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(async () => {
    setState('loading');
    const { data, error } = await supabase.from('calls').select('transcript').eq('id', callId).maybeSingle();
    if (error) { setState('error'); return; }
    setTranscript((data as { transcript: string | null } | null)?.transcript ?? null);
    setState('ready');
  }, [callId]);
  useEffect(() => { void load(); }, [load]);

  if (state === 'loading') return <div role="status" aria-label={t('qa.evidenceLoading')}><Skeleton className="h-16 rounded-inset" /></div>;
  if (state === 'error') {
    return (
      <div role="alert" className="flex items-center gap-2 text-xs text-text-primary">
        <span>{t('qa.evidenceError')}</span>
        <Button type="button" variant="secondary" size="sm" onClick={() => void load()}>{t('common.tryAgain')}</Button>
      </div>
    );
  }
  if (!transcript) return <p className="text-xs text-text-secondary">{t('qa.evidenceMissing')}</p>;

  return (
    <SealedText value={transcript}>
      {(text) => {
        const turns = evidenceTurns(text);
        return (
          <ul className="space-y-2">
            {clips.map((c, i) => (
              <li key={i} className="rounded-inset border border-border p-2 text-xs">
                <p className="font-semibold text-text-secondary">
                  {t('qa.clip', { from: c.startTurn + 1, to: c.endTurn + 1, dimension: t(`qa.dim.${c.dimension}`) })} — {t(`qa.${c.note}`)}
                </p>
                {turns.slice(c.startTurn, Math.min(c.endTurn + 1, c.startTurn + MAX_TURNS_PER_CLIP)).map((turn) => (
                  <p key={turn.index} className="mt-1 text-text-primary">
                    <span className="font-medium">{turn.role === 'caller' ? t('qa.caller') : t('qa.agent')}: </span>
                    <bdi>{turn.text}</bdi>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        );
      }}
    </SealedText>
  );
}
