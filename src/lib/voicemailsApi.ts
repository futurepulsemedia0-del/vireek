import { supabase } from '@/lib/supabase';
import {
  VOICEMAIL_PAGE_SIZE,
  classifyDetailError,
  parseVoicemailDetail,
  parseVoicemailRows,
  type DetailErrorKind,
  type VoicemailCursor,
  type VoicemailDetail,
  type VoicemailRow,
} from '@/lib/voicemailsCore';

export class VoicemailDetailError extends Error {
  readonly kind: DetailErrorKind;
  constructor(kind: DetailErrorKind) {
    super(kind);
    this.name = 'VoicemailDetailError';
    this.kind = kind;
  }
}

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

/** Audited read (rate-limited, sensitive-read log). Call when a card is opened, never in bulk. */
export async function readVoicemailDetail(callsId: string): Promise<VoicemailDetail | null> {
  const { data, error } = await supabase.rpc('read_voicemail_detail', { p_calls_id: callsId });
  if (error) throw new VoicemailDetailError(classifyDetailError(error));
  return parseVoicemailDetail(data);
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
