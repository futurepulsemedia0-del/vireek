// supabase/functions/_shared/call-routing/ports.ts
//
// Supabase adapter for live.ts. Service-role client only. Every query is scoped by the account owner id that the
// caller resolved from the telephony event; nothing here trusts a caller-supplied tenant id.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import type { AuditRow, Ports, PublishedRow } from "./live.ts";
import type { LiveMode, RoutingMember } from "./engine.ts";

const MODES: readonly LiveMode[] = ["off", "shadow", "enforce"];
const MAX_MEMBERS = 500;

export function createSupabaseRoutingPorts(admin: SupabaseClient): Ports {
  return {
    async loadPublished(userId: string): Promise<PublishedRow | null> {
      const { data, error } = await admin
        .from("call_routing_configs")
        .select("published, published_version, live_mode")
        .eq("account_owner_id", userId)
        .maybeSingle();
      if (error) throw new Error(`routing_config_read_failed`);
      if (!data || data.published === null || data.published === undefined) return null;
      const mode = MODES.includes(data.live_mode as LiveMode) ? (data.live_mode as LiveMode) : "off";
      return {
        published: data.published,
        publishedVersion: typeof data.published_version === "number" ? data.published_version : 0,
        liveMode: mode,
      };
    },

    async loadMembers(userId: string): Promise<RoutingMember[]> {
      const { data, error } = await admin
        .from("team_members")
        .select("id, member_phone, languages")
        .eq("account_owner_id", userId)
        .limit(MAX_MEMBERS);
      if (error) throw new Error(`routing_members_read_failed`);
      return (data ?? []).map((m: { id: string; member_phone: string | null; languages: string[] | null }) => ({
        id: m.id,
        phone: m.member_phone ?? null,
        languages: Array.isArray(m.languages) ? m.languages : [],
      }));
    },

    async recordDecision(row: AuditRow): Promise<void> {
      const { error } = await admin
        .from("call_routing_decisions")
        .upsert(row, { onConflict: "account_owner_id,vapi_call_id", ignoreDuplicates: true });
      if (error) throw new Error(`routing_audit_write_failed`);
    },
  };
}
