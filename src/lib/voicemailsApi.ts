import { supabase } from '@/lib/supabase';
import {
  VOICEMAIL_PAGE_SIZE,
  parseVoicemailRows,
  type VoicemailCursor,
  type VoicemailRow,
} from '@/lib/voicemailsCore';

export async function listVoicemails(opts: { unheardOnly: boolean; cursor: VoicemailCursor | null }): Promise<VoicemailRow[]> {
  const { data, error } = await supabase.rpc('list_voicemails', {
    p_unheard_only: opts.unheardOnly,
    p_limit: VOICEMAIL_PAGE_SIZE,
    p_before: opts.cursor?.before ?? null,
    p_before_id: opts.cursor?.beforeId ?? null,
  });
  if (error) throw new Error(error.message);
  return parseVoicemailRows(data);
}

/** Returns the stored listened timestamp (ISO). */
export async function markVoicemailListened(callsId: string): Promise<string> {
  const { data, error } = await supabase.rpc('voicemail_mark_listened', { p_calls_id: callsId });
  if (error) throw new Error(error.message);
  return typeof data === 'string' ? data : new Date().toISOString();
}

/** Short-lived signed URL (authorised + audited server-side). Call on demand, never in bulk. */
export async function fetchVoicemailAudioUrl(pbxVoicemailId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('pbx-actions', {
    body: { action: 'media_url', kind: 'voicemail', id: pbxVoicemailId },
  });
  const url = (data as { url?: unknown } | null)?.url;
  if (error || typeof url !== 'string' || !url) throw new Error('audio_unavailable');
  return url;
}
