import { supabase } from '@/lib/supabase';

/** The lead already attached to a call (AI-captured or manual), so staff actions never create a second one. */
export async function findLeadForCall(callId: string, ownerId: string): Promise<string | null> {
  const call = await supabase.from('calls').select('lead_id').eq('id', callId).eq('user_id', ownerId).maybeSingle();
  if (call.error) throw call.error;
  const linked = (call.data as { lead_id: string | null } | null)?.lead_id ?? null;
  let query = supabase.from('leads').select('id').eq('user_id', ownerId).is('deleted_at', null);
  query = linked ? query.eq('id', linked) : query.eq('call_id', callId);
  const lead = await query.order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (lead.error) throw lead.error;
  return (lead.data as { id: string } | null)?.id ?? null;
}
