import { describe, expect, it, vi } from "vitest";
import { collectAddresses, fetchReceivedEmail, fromRelayPayload, fromResend, MAX_ALIASES, selectAliases } from "./core.ts";

const D = "in.vireek.com";

describe("recipient routing", () => {
  it("reads display names, lists and arrays", () => {
    expect(collectAddresses('"Doe, Jane" <ABC@In.Vireek.com>', ["x@y.co, z@y.co"], undefined, 5))
      .toEqual(["abc@in.vireek.com", "x@y.co", "z@y.co"]);
  });
  it("accepts only the exact inbound domain and prefers the +tag variant", () => {
    expect(selectAliases(["abc@evil.com", "abc@in.vireek.com.evil.com", "abc@x.in.vireek.com"], D)).toEqual([]);
    expect(selectAliases(["abc@in.vireek.com", "abc+fm@in.vireek.com"], " IN.vireek.com ")).toEqual([{ token: "abc", localPart: "abc+fm" }]);
  });
  it("accepts any domain when none is configured and caps fan-out", () => {
    expect(selectAliases(["abc@relay.test"], undefined)).toHaveLength(1);
    expect(selectAliases(Array.from({ length: 30 }, (_, i) => `t${i}@${D}`), D)).toHaveLength(MAX_ALIASES);
  });
});

describe("normalisation", () => {
  it("relay payload: keeps sender name, derives text from html, strips NUL", () => {
    const mail = fromRelayPayload({ to: `abc@${D}`, from: "Jane <jane@x.co>", subject: "a\r\nb", html: "<p>Hi\u0000</p><script>x()</script>" });
    expect(mail).toMatchObject({ from: "jane@x.co", fromName: "Jane", subject: "a b", text: "Hi" });
    expect(mail?.html).not.toContain("\u0000");
    expect(fromRelayPayload({ to: `abc@${D}`, from: "nobody" })).toBeNull();
    expect(fromRelayPayload(null)).toBeNull();
  });
  it("resend: merges event and message, forwarding recipient first", () => {
    const mail = fromResend(
      { from: "jane@x.co", to: ["office@customer.com"], received_for: [`abc@${D}`], subject: "s" },
      { text: null, html: "<b>yo</b>", headers: { From: "Jane <jane@x.co>", "Auto-Submitted": "no" }, authentication: { dmarc: "fail" } },
    );
    expect(mail).toMatchObject({ fromName: "Jane", text: "yo", dmarc: "fail", headers: { "auto-submitted": "no" } });
    expect(mail?.recipients[0]).toBe(`abc@${D}`);
  });
});

describe("fetchReceivedEmail", () => {
  it("authenticates, and rejects ids that could alter the path", async () => {
    const f = vi.fn(async () => new Response("{}"));
    await fetchReceivedEmail("56761188-7520-42d8", "re_k", f as unknown as typeof fetch);
    expect(f.mock.calls[0]).toMatchObject(["https://api.resend.com/emails/receiving/56761188-7520-42d8?html_format=cid", { headers: { Authorization: "Bearer re_k" } }]);
    await expect(fetchReceivedEmail("../domains", "re_k", f as unknown as typeof fetch)).rejects.toThrow("invalid");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("throws on provider errors so the webhook is retried", async () => {
    await expect(fetchReceivedEmail("56761188-7520", "k", (async () => new Response("", { status: 401 })) as typeof fetch)).rejects.toThrow("401");
  });
});
