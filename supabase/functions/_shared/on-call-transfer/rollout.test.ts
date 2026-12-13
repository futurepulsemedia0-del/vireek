// @vitest-environment node
import { describe, expect, it } from "vitest";
import { WARM_TRANSFER_FLAG_KEY, resolveRollout } from "./runtime.ts";

const U = "11111111-1111-1111-1111-111111111111";

describe("resolveRollout", () => {
  it("off and unknown values never consult the flag", async () => {
    let calls = 0;
    const isOn = async () => { calls++; return true; };
    expect(await resolveRollout(U, undefined, isOn)).toBe("off");
    expect(await resolveRollout(U, "off", isOn)).toBe("off");
    expect(await resolveRollout(U, "yes", isOn)).toBe("off");
    expect(calls).toBe(0);
  });
  it("shadow applies to every tenant without consulting the flag", async () => {
    let calls = 0;
    expect(await resolveRollout(U, "shadow", async () => { calls++; return false; })).toBe("shadow");
    expect(calls).toBe(0);
  });
  it("on needs the per-tenant flag, using the registered key and the tenant id", async () => {
    const seen: [string, string][] = [];
    expect(await resolveRollout(U, "on", async (k, t) => { seen.push([k, t]); return true; })).toBe("on");
    expect(seen).toEqual([[WARM_TRANSFER_FLAG_KEY, U]]);
    expect(WARM_TRANSFER_FLAG_KEY).toBe("warm_transfer_on_call");
    expect(await resolveRollout(U, "on", async () => false)).toBe("shadow");
  });
  it("a failing flag lookup degrades to shadow, never to on", async () => {
    expect(await resolveRollout(U, "on", async () => { throw new Error("rpc down"); })).toBe("shadow");
  });
});
