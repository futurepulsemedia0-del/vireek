// I/O for the Voicemails inbox. Audio and transcripts are only fetched on an explicit user action,
// always through an authorised + logged server path:
//   pbx    -> edge function pbx-actions (media_url) / RPC pbx_read_voicemail_transcript
//   legacy -> RPC read_call_sensitive (existing sensitive-read log)
import { supabase } from '@/lib/supabase';
import { classifyAccessError, readCallSensitive } from '@/lib/privacy/accessLog';
import {
  PAGE_SIZE, parseInboxRows, type InboxCursor, type VoicemailItem,
} from '@/lib/voicemailInbox';

export type VoicemailErrorKind = 'forbidden' | 'rate_limited' | 'unavailable' | 'unknown';

export class VoicemailError extends Error {
  readonly kind: VoicemailErrorKind;
  constructor(kind: VoicemailErrorKind) {
    super(kind);
    this.name = 'VoicemailError';
    this.kind = kind;
  }
}

export const errorKind = (e: unknown): VoicemailErrorKind => (e instanceof VoicemailError ? e.kind : 'unknown');

function fromAccess(err: { code?: string; message?: string }): VoicemailError {
  switch (classifyAccessError(err).kind) {
    case 'forbidden': return new VoicemailError('forbidden');
    case 'rate_limited': return new VoicemailError('rate_limited');
    default: return new VoicemailError('unknown');
  }
}

export async function fetchInboxPage(cursor: InboxCursor | null, unheardOnly: boolean): Promise<VoicemailItem[]> {
  const { data, error } = await supabase.rpc('list_voicemail_inbox', {
    p_limit: PAGE_SIZE,
    p_before: cursor?.before ?? null,
    p_before_id: cursor?.beforeId ?? null,
    p_unheard_only: unheardOnly,
  });
  if (error) throw new VoicemailError('unknown');
  return parseInboxRows(data);
}

export async function fetchUnheardCount(): Promise<number> {
  const { data, error } = await supabase.rpc('voicemail_unheard_count');
  if (error) throw new VoicemailError('unknown');
  return typeof data === 'number' && data >= 0 ? data : 0;
}

/** Returns the new listened_at (ISO) or null when marked unheard. Throws VoicemailError on failure. */
export async function setListenedRemote(item: Pick<VoicemailItem, 'id' | 'source'>, listened: boolean): Promise<string | null> {
  if (item.source === 'pbx') {
    const { error } = await supabase.rpc('pbx_set_voicemail_listened', { p_id: item.id, p_listened: listened });
    if (error) throw fromAccess(error);
    return listened ? new Date().toISOString() : null;
  }
  const stamp = listened ? new Date().toISOString() : null;
  const { error } = await supabase.from('calls').update({ voicemail_listened_at: stamp }).eq('id', item.id).eq('is_voicemail', true);
  if (error) throw new VoicemailError('unknown');
  return stamp;
}

export async function loadAudioUrl(item: Pick<VoicemailItem, 'id' | 'source'>): Promise<string> {
  if (item.source === 'pbx') {
    const { data, error } = await supabase.functions.invoke('pbx-actions', { body: { action: 'media_url', kind: 'voicemail', id: item.id } });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      throw new VoicemailError(status === 403 ? 'forbidden' : status === 404 ? 'unavailable' : 'unknown');
    }
    const url = (data as { url?: unknown } | null)?.url;
    if (typeof url !== 'string' || !url.startsWith('https://')) throw new VoicemailError('unavailable');
    return url;
  }
  try {
    const r = await readCallSensitive(item.id);
    if (!r?.recordingUrl) throw new VoicemailError('unavailable');
    return r.recordingUrl;
  } catch (e) {
    if (e instanceof VoicemailError) throw e;
    const kind = (e as { kind?: string })?.kind;
    throw new VoicemailError(kind === 'forbidden' ? 'forbidden' : kind === 'rate_limited' ? 'rate_limited' : 'unknown');
  }
}

export async function loadTranscript(item: Pick<VoicemailItem, 'id' | 'source'>): Promise<string> {
  if (item.source === 'pbx') {
    const { data, error } = await supabase.rpc('pbx_read_voicemail_transcript', { p_id: item.id });
    if (error) throw fromAccess(error);
    if (typeof data !== 'string' || data.trim() === '') throw new VoicemailError('unavailable');
    return data;
  }
  try {
    const r = await readCallSensitive(item.id);
    if (!r?.transcript || r.transcript.trim() === '') throw new VoicemailError('unavailable');
    return r.transcript;
  } catch (e) {
    if (e instanceof VoicemailError) throw e;
    const kind = (e as { kind?: string })?.kind;
    throw new VoicemailError(kind === 'forbidden' ? 'forbidden' : kind === 'rate_limited' ? 'rate_limited' : 'unknown');
  }
}
