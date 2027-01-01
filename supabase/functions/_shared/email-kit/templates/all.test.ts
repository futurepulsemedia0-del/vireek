import { describe, expect, it } from "vitest";
import { renderSkeleton } from "../renderSkeleton.ts";
import { commonVars } from "../sendTemplate.ts";
import { TEMPLATES } from "./index.ts";

const env = (n: string) => (n.startsWith("COMPANY") || n.endsWith("_URL") ? "https://example.com" : undefined);

describe("every registered email", () => {
  it.each(Object.keys(TEMPLATES))("%s renders completely", (key) => {
    const t = TEMPLATES[key];
    const copy = t.copy.en(t.sample);
    const { html } = renderSkeleton(t.skeleton, { ...commonVars(env), ...t.sample, ...copy });
    expect(html).not.toMatch(/\{\{|<!--each:/);
    expect(copy.subject.length).toBeLessThanOrEqual(60);
  });
});
