// supabase/functions/_shared/call-summary-email/sweep.ts
//
// Pure orchestration for ONE claimed outbox row (no Deno/Node APIs: every side effect goes through `Ports`),
// so retry, partial-failure and tenant-scoping behaviour is unit-tested. The edge function only wires real ports.

import {
  backoffSeconds,
  buildCallSummaryEmail,
  decideSend,
  resolveRecipients,
  type CallSummaryCall,
  type CallSummaryPrefs,
} from "./compose.ts";

export interface OutboxRow {
  id: string;
  user_id: string;
  call_id: string;
  attempts: number;
  /** ISO time the row was queued; used to drop emails that are no longer worth sending. */
  created_at?: string;
}

export interface OwnerRecord {
  email: string | null;
  company_name: string | null;
  preferred_language: string | null;
}

export type FinalStatus = "sent" | "skipped" | "failed" | "dead" | "deferred";

export interface FinishPatch {
  /** 'pending' = put back in the queue (rate-limit deferral). */
  status: "sent" | "skipped" | "failed" | "dead" | "pending";
  attempts?: number;
  skip_reason?: string | null;
  recipients_count?: number;
  last_error?: string | null;
  next_attempt_at?: string;
  sent_at?: string;
}

export interface Ports {
  flagOn(userId: string): Promise<boolean>;
  /** MUST filter by BOTH id and user_id (tenant scoping). */
  loadCall(userId: string, callId: string): Promise<CallSummaryCall | null>;
  loadPrefs(userId: string): Promise<Partial<CallSummaryPrefs> | null>;
  loadOwner(userId: string): Promise<OwnerRecord | null>;
  /** Active team members of THIS owner account only. */
  loadTeamEmails(userId: string): Promise<string[]>;
  /** IANA zone from business_regional_settings.time_zone, or null (then the email shows UTC). */
  loadTimeZone(userId: string): Promise<string | null>;
  /** Number of summary emails already sent to this account since `sinceIso`. */
  recentSentCount(userId: string, sinceIso: string): Promise<number>;
  send(to: string, subject: string, html: string, text: string): Promise<{ ok: boolean; error?: string }>;
  /** Persists the outcome; must only update a row that is still status = 'sending'. */
  finish(id: string, patch: FinishPatch): Promise<void>;
  now(): number;
  log(event: string, data: Record<string, unknown>): void;
}

export interface SweepSettings {
  siteUrl: string;
  dryRun: boolean;
  maxAttempts: number;
  /** Max emails per account per rolling hour for ordinary calls. Excess rows are deferred, not dropped. */
  hourlyCap: number;
  /** Max emails per account per rolling hour including emergencies (flood protection). */
  hardHourlyCap: number;
  /** A row older than this is skipped as 'expired' instead of sending a stale summary. */
  maxAgeMs: number;
  deferSeconds: number;
}

export const DEFAULT_SWEEP_LIMITS = { hourlyCap: 30, hardHourlyCap: 100, maxAgeMs: 24 * 3600 * 1000, deferSeconds: 600 } as const;

/** Provider errors can echo addresses; keep them out of the table and the logs. */
export function safeError(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : "unknown error";
  return raw.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]").replace(/\s+/g, " ").slice(0, 300);
}

export async function processRow(row: OutboxRow, ports: Ports, settings: SweepSettings): Promise<FinalStatus> {
  const skip = async (reason: string): Promise<FinalStatus> => {
    await ports.finish(row.id, { status: "skipped", skip_reason: reason });
    ports.log("call_summary_email_skipped", { id: row.id, reason });
    return "skipped";
  };

  try {
    // Kill switch: turning the flag off stops sending even for rows already queued.
    if (!(await ports.flagOn(row.user_id))) return await skip("flag_off");

    const createdMs = row.created_at ? Date.parse(row.created_at) : NaN;
    if (Number.isFinite(createdMs) && ports.now() - createdMs > settings.maxAgeMs) return await skip("expired");

    const call = await ports.loadCall(row.user_id, row.call_id);
    if (!call) return await skip("call_missing");

    const prefs = await ports.loadPrefs(row.user_id);
    const decision = decideSend(call, prefs);
    if (!decision.send) return await skip(decision.reason);

    const owner = await ports.loadOwner(row.user_id);
    const includeTeam = prefs?.include_team === true;
    const team = includeTeam ? await ports.loadTeamEmails(row.user_id) : [];
    const recipients = resolveRecipients(owner?.email, team, includeTeam);
    if (recipients.length === 0) return await skip("no_recipient");

    if (settings.dryRun) return await skip("dry_run");

    // Flood protection: a burst of calls (or an attacker dialling the number in a loop) must not bury the owner.
    // Excess rows wait and go out at the capped rate; they are not lost.
    const recent = await ports.recentSentCount(row.user_id, new Date(ports.now() - 3600_000).toISOString());
    const cap = call.is_emergency ? settings.hardHourlyCap : settings.hourlyCap;
    if (recent >= cap) {
      await ports.finish(row.id, {
        status: "pending",
        attempts: Math.max(0, row.attempts - 1),
        next_attempt_at: new Date(ports.now() + settings.deferSeconds * 1000).toISOString(),
        last_error: null,
      });
      ports.log("call_summary_email_deferred", { id: row.id, recent, cap });
      return "deferred";
    }

    const mail = buildCallSummaryEmail({
      locale: owner?.preferred_language,
      call,
      prefs,
      siteUrl: settings.siteUrl,
      businessName: owner?.company_name,
      timeZone: await ports.loadTimeZone(row.user_id),
    });

    let ok = 0;
    const errors: string[] = [];
    for (const to of recipients) {
      const r = await ports.send(to, mail.subject, mail.html, mail.text);
      if (r.ok) ok += 1;
      else errors.push(safeError(r.error));
    }

    if (ok > 0) {
      // Partial success is final: retrying would email the recipients that already got it.
      await ports.finish(row.id, {
        status: "sent",
        recipients_count: ok,
        sent_at: new Date(ports.now()).toISOString(),
        last_error: errors.length ? `${errors.length} of ${recipients.length} failed: ${errors[0]}`.slice(0, 500) : null,
      });
      ports.log("call_summary_email_sent", { id: row.id, recipients: ok, failed: errors.length });
      return "sent";
    }
    return await fail(row, ports, settings, errors[0] ?? "send failed");
  } catch (e) {
    return await fail(row, ports, settings, safeError(e));
  }
}

async function fail(row: OutboxRow, ports: Ports, settings: SweepSettings, error: string): Promise<FinalStatus> {
  const dead = row.attempts >= settings.maxAttempts;
  await ports.finish(row.id, {
    status: dead ? "dead" : "failed",
    last_error: error.slice(0, 500),
    ...(dead ? {} : { next_attempt_at: new Date(ports.now() + backoffSeconds(row.attempts) * 1000).toISOString() }),
  });
  ports.log("call_summary_email_failed", { id: row.id, attempts: row.attempts, dead, error });
  return dead ? "dead" : "failed";
}
