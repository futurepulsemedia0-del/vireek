import { describe, expect, it } from "vitest";
import { parseDestination } from "./logic.ts";

describe("PBX destination type `routing`", () => {
  it("is accepted without an id and keeps only its type", () => {
    expect(parseDestination({ type: "routing", id: "ignored", number: "+15125550123" })).toEqual({ type: "routing" });
  });
  it("unknown types still fall back to voicemail, existing types are unchanged", () => {
    expect(parseDestination({ type: "routing2" })).toEqual({ type: "voicemail" });
    expect(parseDestination({ type: "external", number: "+15125550123" })).toEqual({ type: "external", number: "+15125550123" });
    expect(parseDestination({ type: "external", number: "5125550123" })).toEqual({ type: "voicemail" });
    expect(parseDestination({ type: "ai" })).toEqual({ type: "ai" });
  });
});
