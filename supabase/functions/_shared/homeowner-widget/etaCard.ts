// supabase/functions/_shared/homeowner-widget/etaCard.ts
//
// Homeowner ETA / booking card + web-push decisions. Pure: no Deno, no I/O (Vitest / node --test safe).
//
// Input is the row get_job_tracking(p_token) already returns (display-safe, token-gated, gated by
// business_profile.allow_live_tracking). This module only NARROWS it further for a home-screen card:
// NO coordinates, NO customer name, NO photo URL, NO review token.

export type JobStatus = "scheduled" | "en_route" | "in_progress" | "completed" | "cancelled" | "no_show";

export interface TrackingRow {
  business_name?: string | null;
  service_type?: string | null;
  job_status?: string | null;
  scheduled_datetime?: string | null;
  technician_name?: string | null;
  eta_minutes?: number | null;
  eta_set_at?: string | null;
  arrival_window_start?: string | null;
  arrival_window_end?: string | null;
  can_reschedule?: boolean | null;
  server_time?: string | null;
}

export interface EtaCard {
  business_name: string | null;
  service_type: string | null;
  status: JobStatus;
  technician_first_name: string | null;
  /** Whole minutes left of a technician-set ETA (0 once elapsed). null = no ETA set / not en route. */
  eta_minutes_remaining: number | null;
  scheduled_at: string | null;
  window_start: string | null;
  window_end: string | null;
  can_reschedule: boolean;
  /** Server clock, so the client can correct for a skewed device clock. */
  server_time: string;
  /** How long the client should wait before asking again. */
  poll_after_seconds: number;
}

const STATUSES: readonly JobStatus[] = ["scheduled", "en_route", "in_progress", "completed", "cancelled", "no_show"];
export const TERMINAL_STATUSES: readonly JobStatus[] = ["completed", "cancelled", "no_show"];

const clip = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

const isoOrNull = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

export function firstName(full: unknown): string | null {
  const s = clip(full, 120);
  return s ? s.split(/\s+/)[0] : null;
}

export function minutesRemaining(etaMinutes: unknown, etaSetAt: unknown, nowMs: number): number | null {
  if (typeof etaMinutes !== "number" || !Number.isFinite(etaMinutes) || etaMinutes < 0) return null;
  if (typeof etaSetAt !== "string") return null;
  const setAt = Date.parse(etaSetAt);
  if (Number.isNaN(setAt)) return null;
  return Math.max(0, Math.floor(etaMinutes) - Math.max(0, Math.floor((nowMs - setAt) / 60_000)));
}

export function pollAfterSeconds(status: JobStatus): number {
  switch (status) {
    case "en_route": return 20;
    case "in_progress": return 60;
    case "scheduled": return 120;
    default: return 3600;
  }
}

/** Returns null when the row is not a usable tracking row. */
export function buildEtaCard(row: TrackingRow | null | undefined, nowMs: number): EtaCard | null {
  if (!row || typeof row !== "object") return null;
  const status = STATUSES.find((s) => s === row.job_status);
  if (!status) return null;
  return {
    business_name: clip(row.business_name, 120),
    service_type: clip(row.service_type, 120),
    status,
    technician_first_name: firstName(row.technician_name),
    eta_minutes_remaining: status === "en_route" ? minutesRemaining(row.eta_minutes, row.eta_set_at, nowMs) : null,
    scheduled_at: isoOrNull(row.scheduled_datetime),
    window_start: isoOrNull(row.arrival_window_start),
    window_end: isoOrNull(row.arrival_window_end),
    can_reschedule: row.can_reschedule === true && !TERMINAL_STATUSES.includes(status),
    server_time: new Date(nowMs).toISOString(),
    poll_after_seconds: pollAfterSeconds(status),
  };
}

// ------------------------------------------------------------------------------------------
// Web push
// ------------------------------------------------------------------------------------------

export type PushKind = "status" | "eta";

export interface PushPayload {
  title: string;
  body: string;
  /** Same-origin path the notification opens. Contains the job token: it is encrypted end-to-end to the device. */
  url: string;
  tag: string;
}

export const ETA_PUSH_MIN_INTERVAL_MS = 5 * 60_000;

/** Stable key of what a notification announced; used to avoid sending the same thing twice. */
export function pushKey(kind: PushKind, card: EtaCard): string {
  return kind === "status" ? `status:${card.status}` : `eta:${card.eta_minutes_remaining ?? "none"}`;
}

export function buildPushPayload(kind: PushKind, card: EtaCard, token: string, jobId: string): PushPayload | null {
  const who = card.business_name ?? "Your service provider";
  const url = `/track/${token}?source=push`;
  const tag = `vireek-job-${jobId}`;
  if (kind === "status") {
    switch (card.status) {
      case "en_route": {
        const tech = card.technician_first_name ? `${card.technician_first_name} is` : "Your technician is";
        const eta = card.eta_minutes_remaining !== null ? ` about ${card.eta_minutes_remaining} min away` : " on the way";
        return { title: who, body: `${tech}${eta}.`, url, tag };
      }
      case "in_progress": return { title: who, body: "Your technician has arrived.", url, tag };
      case "cancelled": return { title: who, body: "Your visit was cancelled. Tap for details.", url, tag };
      default: return null; // scheduled / completed / no_show: nothing the homeowner needs a buzz for
    }
  }
  if (card.status !== "en_route" || card.eta_minutes_remaining === null) return null;
  return { title: who, body: `Updated arrival: about ${card.eta_minutes_remaining} min away.`, url, tag };
}

export interface SubscriptionState {
  last_notified_at: string | null;
  last_kind: string | null;
}

/** Decides whether ONE device gets this notification now. */
export function shouldNotify(sub: SubscriptionState, kind: PushKind, card: EtaCard, nowMs: number): boolean {
  const key = pushKey(kind, card);
  if (sub.last_kind === key) return false; // already told this device exactly this
  if (kind === "eta") {
    const last = sub.last_notified_at ? Date.parse(sub.last_notified_at) : NaN;
    if (!Number.isNaN(last) && nowMs - last < ETA_PUSH_MIN_INTERVAL_MS) return false; // do not spam countdown changes
  }
  return true;
}
