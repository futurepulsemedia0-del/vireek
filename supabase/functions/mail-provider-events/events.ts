export interface BlockEvent {
  email: string;
  reason: "bounce" | "complaint";
  provider: "brevo" | "mailjet";
}

function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return diff === 0;
}

export function isAuthorized(header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  return safeEqual(header, `Bearer ${secret}`) || safeEqual(header, `Basic ${btoa(`mailjet:${secret}`)}`);
}

/** Brevo posts one object, Mailjet an object or an array. Soft bounces are ignored. */
export function parseEvents(payload: unknown): BlockEvent[] {
  const out: BlockEvent[] = [];
  for (const item of (Array.isArray(payload) ? payload : [payload]).slice(0, 500)) {
    const e = (item ?? {}) as Record<string, unknown>;
    if (typeof e.email !== "string" || e.email.length > 254 || !e.email.includes("@")) continue;
    const provider = "MessageID" in e || "mj_message_id" in e ? "mailjet" : "brevo";
    if (e.event === "spam") out.push({ email: e.email, reason: "complaint", provider });
    else if (e.event === "hard_bounce" || e.event === "invalid_email" || (e.event === "bounce" && e.hard_bounce === true)) {
      out.push({ email: e.email, reason: "bounce", provider });
    }
  }
  return out;
}
