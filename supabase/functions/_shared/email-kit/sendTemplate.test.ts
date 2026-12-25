import { describe, expect, it, vi } from "vitest";
import { sendTemplate, type AdminClient } from "./sendTemplate.ts";
import { TEMPLATES } from "./templates/index.ts";

const env = (n: string) =>
  ({ RESEND_API_KEY: "test", COMPANY_LEGAL_NAME: "Vireek Test", COMPANY_POSTAL_ADDRESS: "1 Test Street" } as Record<string, string>)[n];

function db(claimed = true): AdminClient {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }) };
  return { from: () => q, rpc: vi.fn(async (fn: string) => ({ data: fn === "claim_email_send" ? claimed : null, error: null })) };
}
const t = TEMPLATES["auth.verify_email"];
const input = { key: t.key, to: "Alex@Example.com", data: t.sample };
const ok = () => vi.fn(async () => new Response("{}", { status: 200 }));

describe("sendTemplate", () => {
  it("sends a fully rendered email with an idempotency key", async () => {
    const f = ok();
    expect(await sendTemplate(db(), input, { env, fetch: f as typeof fetch })).toEqual({ status: "sent" });
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    const body = JSON.parse(init.body as string);
    expect(body.html).not.toMatch(/\{\{|<!--(if|each):/);
    expect(body.to).toEqual(["alex@example.com"]);
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toHaveLength(64);
    expect(body.html).not.toContain("Was this email useful");
  });
  it("does not send twice", async () => {
    const f = ok();
    expect((await sendTemplate(db(false), input, { env, fetch: f as typeof fetch })).status).toBe("duplicate");
    expect(f).not.toHaveBeenCalled();
  });
  it("escapes user data", async () => {
    const f = ok();
    await sendTemplate(db(), { ...input, data: { ...t.sample, first_name: "<script>" } }, { env, fetch: f as typeof fetch });
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).html).not.toContain("<script>");
  });
  it("fails on missing data, bad recipient and provider error", async () => {
    const f = ok();
    expect((await sendTemplate(db(), { ...input, data: { ...t.sample, action_url: "" } }, { env, fetch: f as typeof fetch })).error).toContain("action_url");
    expect((await sendTemplate(db(), { ...input, to: "nope" }, { env })).error).toBe("invalid_recipient");
    const bad = vi.fn(async () => new Response("x", { status: 500 }));
    expect((await sendTemplate(db(), input, { env, fetch: bad as typeof fetch })).error).toBe("provider_500");
  });
});
