/**
 * PBX line destination `routing`: "follow the account's published call-routing flow".
 *
 * The flow is evaluated with the time-based rules only (a PBX caller has not said anything yet, so there is no emergency,
 * language or department). The decision is turned into one of the PBX destination types pbx-voice already executes:
 *   human step  -> external number     (E.164, validated by the engine)
 *   voicemail   -> voicemail
 *   anything else, or flags off / shadow / error / timeout -> ai   (the AI receptionist answers; with no AI
 *   fallback URL on the line pbx-voice falls through to voicemail, so a caller is never left without an answer)
 * Never throws. `routing` is never returned, so pbx-voice cannot loop.
 */
import { evaluatePbxRouting, withTimeout, type AdminLike, type RuntimeResult } from './runtime.ts';

export interface PbxRoutedDestination {
  type: 'external' | 'ai' | 'voicemail';
  number?: string;
}

export function destinationFromRouting(r: Pick<RuntimeResult, 'mode' | 'kind' | 'applied' | 'destination'>): PbxRoutedDestination {
  if (r.applied && r.destination) return { type: 'external', number: r.destination.number };
  if (r.mode === 'live' && r.kind === 'voicemail') return { type: 'voicemail' };
  return { type: 'ai' };
}

export async function resolvePbxRoutingDestination(
  deps: { admin: AdminLike; isOn: (key: string, tenantId: string) => Promise<boolean>; now?: () => Date; log?: (event: string, data: Record<string, unknown>) => void },
  accountOwnerId: string,
  callId: string,
): Promise<PbxRoutedDestination> {
  try {
    const profile = await withTimeout(
      Promise.resolve(deps.admin.from('business_profile').select('business_hours, holidays').eq('user_id', accountOwnerId).limit(1)),
      800,
    ) as { data?: { business_hours?: unknown; holidays?: unknown }[] | null };
    const row = Array.isArray(profile?.data) ? profile.data[0] : null;
    const result = await evaluatePbxRouting(deps, {
      tenantId: accountOwnerId,
      vapiCallId: `pbx:${callId}`,
      businessHours: (row?.business_hours ?? null) as never,
      holidays: (row?.holidays ?? null) as never,
      emergency: false,
      language: '',
      legacy: { source: 'none', number: null },
    });
    return destinationFromRouting(result);
  } catch {
    return { type: 'ai' };
  }
}
