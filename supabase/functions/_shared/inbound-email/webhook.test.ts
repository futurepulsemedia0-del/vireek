// Drives the real email-webhook handler against an in-memory database.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { signSvix } from "../email-campaigns/svix.ts";

const db = vi.hoisted(() => ({
  profiles: {} as Record<string, string>,
  inboundEnabled: true,
  failInsert: false,
  messages: [] as Record<string, unknown>[],
  claims: new Map<string, string>(),
  autoReply: 0,
}));

vi.mock("npm:@supabase/supabase-js@2.57.4", () => ({
  createClient: () => ({
    rpc: async (fn: string, a: Record<string, string>) => {
      const key = `${a.p_provider}|${a.p_event_id}`;
      if (fn === "begin_webhook_event") {
        const seen = db.claims.get(key);
        if (seen === "processed") return { data: "duplicate", error: null };
        db.claims.set(key, "processing");
        return { data: seen ? "retry" : "new", error: null };
      }
      if (fn === "finish_webhook_event") db.claims.set(key, a.p_error ? "failed" : "processed");
      return { data: null, error: null };
    },
    from: (table: string) => {
      let value = "";
      let row: Record<string, unknown> = {};
      const q = {
        select: () => q,
        eq: (_c: string, v: string) => { value = v; return q; },
        upsert: () => q,
        insert: (r: Record<string, unknown>) => { row = r; return q; },
        maybeSingle: async () => ({
          data: table === "profiles"
            ? (db.profiles[value] ? { id: db.profiles[value] } : null)
            : { inbound_enabled: db.inboundEnabled },
          error: null,
        }),
        single: async () => {
          if (table === "email_conversations") return { data: { id: "c1" }, error: null };
          if (db.failInsert) return { data: null, error: { message: "down" } };
          db.messages.push(row);
          return { data: { id: `m${db.messages.length}` }, error: null };
        },
      };
      return q;
    },
  }),
}));
vi.mock("../http/publicGuardDeno.ts", () => ({ guardPublic: async () => null }));
vi.mock("../autoReply/runtime.ts", () => ({ runAutoReplyInBackground: async () => { db.autoReply += 1; } }));
vi.mock("../lead-marketplace/emailEntry.ts", () => ({ handleMarketplaceEmail: async () => ({ handled: false }) }));
vi.mock("../lead-marketplace/runtime.ts", () => ({ createDeps: () => ({}) }));
vi.mock("../third-party-intake/emailEntry.ts", () => ({ handleThirdPartyEmail: async () => ({ handled: false }) }));
vi.mock("../fm-ingest/emailEntry.ts", () => ({ handleFmPortalEmail: async () => ({ handled: false }) }));
vi.mock("../i18n/customerLanguage.ts", () => ({ recordLanguageFromMessage: async () => {} }));
vi.mock("../compliance/consentChecks.ts", () => ({ recordInboundRevocation: async () => ({ revoked: false }) }));

const env: Record<string, string> = {};
const SECRET = `whsec_${btoa("inbound-test-key")}`;
let handler: (req: Request) => Promise<Response>;

beforeAll(async () => {
  vi.stubGlobal("Deno", { env: { get: (k: string) => env[k] }, serve: (h: typeof handler) => { handler = h; } });
  await import("../../email-webhook/index.ts");
});

beforeEach(() => {
  Object.assign(env, {
    EMAIL_WEBHOOK_SECRET: "s3cret", RESEND_INBOUND_WEBHOOK_SECRET: SECRET, RESEND_API_KEY: "re_k",
    INBOUND_EMAIL_DOMAIN: "in.vireek.com", SUPABASE_URL: "http://db", SUPABASE_SERVICE_ROLE_KEY: "k",
  });
  Object.assign(db, { profiles: { abc: "owner-1" }, inboundEnabled: true, failInsert: false, autoReply: 0 });
  db.messages.length = 0;
  db.claims.clear();
});

const relay = (body: unknown, query = "?secret=s3cret", headers: Record<string, string> = {}) =>
  handler(new Request(`http://x/email-webhook${query}`, { method: "POST", headers, body: JSON.stringify(body) }));
const mail = { to: "abc@in.vireek.com", from: "jane@x.co", text: "hello" };

async function resend(data: unknown, secret = SECRET, type = "email.received") {
  const body = JSON.stringify({ type, data });
  const ts = String(Math.floor(Date.now() / 1000));
  const headers = { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v1,${await signSvix(secret, "msg_1", ts, body)}` };
  return handler(new Request("http://x/email-webhook", { method: "POST", headers, body }));
}

describe("method and authentication matrix", () => {
  it.each(["GET", "HEAD", "PUT", "DELETE", "OPTIONS"])("%s is refused", async (method) => {
    expect((await handler(new Request("http://x/email-webhook?secret=s3cret", { method }))).status).toBe(405);
  });
  it("rejects missing, wrong and unconfigured secrets", async () => {
    expect((await relay(mail, "")).status).toBe(401);
    expect((await relay(mail, "?secret=nope")).status).toBe(401);
    delete env.EMAIL_WEBHOOK_SECRET;
    expect((await relay(mail, "?secret=")).status).toBe(401);
    expect(db.messages).toHaveLength(0);
  });
  it("accepts the legacy query secret and the header", async () => {
    expect((await relay(mail)).status).toBe(200);
    expect((await relay(mail, "", { "x-webhook-secret": "s3cret" })).status).toBe(200);
    expect(db.messages).toHaveLength(2);
  });
  it("never falls back to the shared secret when a signature header is present", async () => {
    expect((await relay(mail, "?secret=s3cret", { "svix-id": "x" })).status).toBe(401);
    expect((await resend({}, `whsec_${btoa("other")}`)).status).toBe(401);
  });
});

describe("delivery", () => {
  it("unknown alias and foreign domain store nothing", async () => {
    expect((await relay({ ...mail, to: "zzz@in.vireek.com" })).status).toBe(200);
    expect((await relay({ ...mail, to: "abc@other.com" })).status).toBe(200);
    expect(db.messages).toHaveLength(0);
  });
  it("honours inbound_enabled = false", async () => {
    db.inboundEnabled = false;
    expect((await relay(mail)).status).toBe(200);
    expect(db.messages).toHaveLength(0);
  });
  it("does not auto-reply to our own domain", async () => {
    await relay({ ...mail, from: "other@in.vireek.com" });
    expect(db.messages).toHaveLength(1);
    expect(db.autoReply).toBe(0);
  });
  it("answers 500 on a storage failure, then stores exactly once across retries", async () => {
    db.failInsert = true;
    const msg = { ...mail, message_id: "<1@x.co>" };
    expect((await relay(msg)).status).toBe(500);
    db.failInsert = false;
    expect((await relay(msg)).status).toBe(200);
    expect((await relay(msg)).status).toBe(200);
    expect(db.messages).toHaveLength(1);
    expect(db.autoReply).toBe(1);
  });
  it("deduplicates a relay without message_id by the Message-ID header", async () => {
    const msg = { ...mail, headers: { "Message-ID": "<2@x.co>" } };
    expect((await relay(msg)).status).toBe(200);
    expect((await relay(msg)).status).toBe(200);
    expect(db.messages).toHaveLength(1);
  });
  it("refuses an oversized body that declares no length", async () => {
    const chunk = new Uint8Array(1_000_000).fill(32);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull: (c) => { if (sent++ < 6) c.enqueue(chunk); else c.close(); },
    });
    const req = new Request("http://x/email-webhook?secret=s3cret", { method: "POST", body, duplex: "half" } as RequestInit);
    expect((await handler(req)).status).toBe(413);
    expect(db.messages).toHaveLength(0);
  });
  it("delivers a signed Resend event and suppresses auto-reply on DMARC fail", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ from: "jane@x.co", text: "hi", authentication: { dmarc: "fail" } })));
    vi.spyOn(globalThis, "fetch").mockImplementation(fetchMock as unknown as typeof fetch);
    const data = { email_id: "56761188-7520-42d8", from: "jane@x.co", to: ["abc@in.vireek.com"] };
    expect((await resend(data)).status).toBe(200);
    expect((await resend(data)).status).toBe(200);
    expect(db.messages).toHaveLength(1);
    expect(db.autoReply).toBe(0);
    vi.restoreAllMocks();
  });
  it("ignores other events and foreign recipients without calling Resend; 503 when unconfigured", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect((await resend({}, SECRET, "email.delivered")).status).toBe(200);
    expect((await resend({ email_id: "56761188-7520", from: "a@x.co", to: ["a@other.com"] })).status).toBe(200);
    delete env.INBOUND_EMAIL_DOMAIN;
    expect((await resend({ email_id: "56761188-7520" })).status).toBe(503);
    expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
