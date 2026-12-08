// Pure validation + generic setup-guide builder for forwarding / SIP handoff. No imports besides the shared E.164
// rule (one definition of "valid number" across Vireek) and no runtime APIs: shared by edge functions, the UI and vitest.

import { E164 } from "../voice-resilience/carrierForwarding.ts";
import type { ConfigIssue, GuideStep, HandoffConfigInput } from "./types.ts";

export const RING_SECONDS_MIN = 5;
export const RING_SECONDS_MAX = 30;
export const RING_SECONDS_DEFAULT = 20;

export interface ParsedSipUri {
  scheme: "sip" | "sips";
  user: string | null;
  host: string;
  port: number | null;
  /** Lower-cased scheme and host; user part kept as typed. */
  normalized: string;
}

const SIP_RE = /^(sips?):(?:([A-Za-z0-9._+-]{1,64})@)?([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?::(\d{1,5}))?$/i;

/** Accepts plain `sip:`/`sips:` addresses only. URI parameters (;x=y) and headers (?x=y) are rejected on purpose. */
export function parseSipUri(input: string | null | undefined): ParsedSipUri | null {
  const s = (input ?? "").trim();
  if (!s || s.length > 255) return null;
  const m = SIP_RE.exec(s);
  if (!m) return null;
  const host = m[3].toLowerCase();
  if (host.includes("..")) return null;
  if (host.split(".").some((label) => label.length === 0 || label.length > 63 || label.startsWith("-") || label.endsWith("-"))) return null;
  let port: number | null = null;
  if (m[4] !== undefined) {
    port = Number(m[4]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  }
  const scheme = m[1].toLowerCase() as "sip" | "sips";
  const user = m[2] ?? null;
  return { scheme, user, host, port, normalized: `${scheme}:${user ? `${user}@` : ""}${host}${port ? `:${port}` : ""}` };
}

/** Strips common separators and returns an E.164 number, or null when it is not one. Never guesses a country code. */
export function normalizeE164(raw: string | null | undefined): string | null {
  const s = (raw ?? "").replace(/[\s().-]/g, "");
  return E164.test(s) ? s : null;
}

export function validateHandoffConfig(cfg: HandoffConfigInput): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  if (cfg.mode === "forward_number") {
    if (!cfg.forwardToNumber?.trim()) issues.push("forward_number_required");
    else if (!normalizeE164(cfg.forwardToNumber)) issues.push("forward_number_invalid");
  } else {
    if (!cfg.sipUri?.trim()) issues.push("sip_uri_required");
    else if (!parseSipUri(cfg.sipUri)) issues.push("sip_uri_invalid");
  }
  const rs = cfg.ringSeconds;
  if (rs !== undefined && rs !== null && (!Number.isInteger(rs) || rs < RING_SECONDS_MIN || rs > RING_SECONDS_MAX)) issues.push("ring_seconds_range");
  return issues;
}

/**
 * Generic, vendor-neutral setup steps. It deliberately names NO vendor menu, product setting or price: those differ by
 * plan and change without notice, and none has been verified here. The only proof that forwarding works is the test call
 * in Phone Resilience (evaluateForwardTest), which is why the last steps always point there.
 */
export function buildForwardingGuide(cfg: HandoffConfigInput): GuideStep[] {
  const ring = Number.isInteger(cfg.ringSeconds) ? (cfg.ringSeconds as number) : RING_SECONDS_DEFAULT;
  const target =
    cfg.mode === "sip_uri"
      ? parseSipUri(cfg.sipUri)?.normalized ?? ""
      : normalizeE164(cfg.forwardToNumber) ?? "";
  return [
    { key: cfg.mode === "sip_uri" ? "target_sip" : "target_number", params: { target } },
    { key: "open_admin" },
    { key: "set_rules", params: { ring } },
    { key: "voicemail_order", params: { ring } },
    { key: "business_hours" },
    { key: "test_call" },
    { key: "undo_path" },
  ];
}
