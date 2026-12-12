import { describe, expect, it } from "vitest";
import { storeCallTranscript } from "./storeTranscript.ts";

const MARK = "sealed://unavailable";
function setup(over: Partial<Parameters<typeof storeCallTranscript>[0]> = {}) {
  const written: string[] = [];
  const failures: unknown[] = [];
  const deps = {
    sealed: false, text: "my basement is flooding",
    seal: async (v: string) => `sealed://${v.length}`,
    write: async (v: string) => { written.push(v); },
    unavailableMarker: MARK,
    onSealFailure: (e: unknown) => { failures.push(e); },
    ...over,
  };
  return { deps, written, failures };
}

describe("storeCallTranscript", () => {
  it("writes plaintext for a tenant without a seal policy", async () => {
    const { deps, written } = setup();
    expect(await storeCallTranscript(deps)).toBe("plain");
    expect(written).toEqual(["my basement is flooding"]);
  });
  it("writes only the sealed value for a sealing tenant", async () => {
    const { deps, written } = setup({ sealed: true });
    expect(await storeCallTranscript(deps)).toBe("sealed");
    expect(written).toEqual(["sealed://23"]);
    expect(written.join()).not.toContain("basement");
  });
  it("FAIL CLOSED: if sealing throws, plaintext is never written", async () => {
    const { deps, written, failures } = setup({ sealed: true, seal: async () => { throw new Error("kms down"); } });
    expect(await storeCallTranscript(deps)).toBe("sealed_unavailable");
    expect(written).toEqual([MARK]);
    expect(written.join()).not.toContain("basement");
    expect(failures).toHaveLength(1);
  });
  it("propagates a write error so the caller can log it", async () => {
    const { deps } = setup({ write: async () => { throw new Error("db"); } });
    await expect(storeCallTranscript(deps)).rejects.toThrow("db");
  });
  it("does not call seal() for non-sealing tenants", async () => {
    let called = 0;
    const { deps } = setup({ seal: async () => { called++; return "x"; } });
    await storeCallTranscript(deps);
    expect(called).toBe(0);
  });
});
