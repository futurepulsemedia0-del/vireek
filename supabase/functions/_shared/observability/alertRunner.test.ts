// supabase/functions/_shared/observability/alertRunner.test.ts
//
// Pipeline tests for runAlertCycle: metrics -> rules -> state machine -> grouping/budget -> delivery -> status page ->
// persisted state, driven through in-memory ports with a controllable clock. Also contract-checks that every runbook
// an alert links to exists in the repo.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, EMPTY_STATE, type AlertState, type RoutedNotification } from "./alertRules.ts";
import { REAL_SLOS, runAlertCycle, type Maintenance, type MetricRow, type RunnerPorts, type SliCountRow } from "./alertRunner.ts";

type Incident = { dedupeKey: string; component?: string };

function harness(init: { pages?: number; maintenance?: Maintenance[] } = {}) {
  const h = {
    clock: new Date("2030-01-01T00:00:00Z"),
    metrics: [] as MetricRow[],
    sli: [] as SliCountRow[],
    states: new Map<string, AlertState>(),
    maintenance: init.maintenance ?? [],
    pages: init.pages ?? 0,
    failDeliveries: false,
    failSaveFor: new Set<string>(),
    failIncidents: false,
    sent: [] as RoutedNotification[],
    opened: [] as Incident[],
    resolved: [] as Incident[],
    advance(minutes: number) { h.clock = new Date(h.clock.getTime() + minutes * 60_000); },
  };
  const ports: RunnerPorts = {
    now: () => h.clock,
    loadMetrics: async () => h.metrics,
    loadSliCounts: async () => h.sli,
    loadStates: async () => new Map(h.states),
    saveState: async (fp, _rule, _scope, st) => {
      if (h.failSaveFor.has(fp)) throw new Error("save failed");
      h.states.set(fp, st);
    },
    loadMaintenance: async () => h.maintenance,
    pagesLastHour: async () => h.pages,
    deliver: async (n) => { if (h.failDeliveries) return false; h.sent.push(n); return true; },
    logDelivery: async () => undefined,
    openIncident: async (a) => { if (h.failIncidents) throw new Error("rpc down"); h.opened.push({ dedupeKey: a.dedupeKey, component: a.component }); },
    resolveIncident: async (a) => { if (h.failIncidents) throw new Error("rpc down"); h.resolved.push({ dedupeKey: a.dedupeKey }); },
  };
  const cycle = async (minutesLater = 2) => { h.advance(minutesLater); h.sent.length = 0; return runAlertCycle(ports); };
  return { h, cycle };
}

const answerRate = (value: number, samples = 50): MetricRow[] => [{ metric: "answer_rate", scope_key: "eu", value, samples }];
const rows = (good: number, total: number, windows = [360, 60, 15]): SliCountRow[] =>
  windows.flatMap((w) => REAL_SLOS.map((s) => ({ window_minutes: w, sli: s.key, good: s.key === "answer" ? good : total, total })));
const healthySli = () => rows(100, 100);
const burningSli = () => rows(70, 100); // 30% bad = 60x the 0.5% budget in every window
// 5% bad over 60/360 min (10x: minor rule) but a clean last 15 min (no major rule).
const minorOnlySli = (): SliCountRow[] => [
  { window_minutes: 360, sli: "answer", good: 950, total: 1000 }, { window_minutes: 60, sli: "answer", good: 95, total: 100 }, { window_minutes: 15, sli: "answer", good: 20, total: 20 },
  { window_minutes: 360, sli: "booking", good: 100, total: 100 }, { window_minutes: 60, sli: "booking", good: 100, total: 100 }, { window_minutes: 15, sli: "booking", good: 100, total: 100 },
];
const byKey = (sent: RoutedNotification[], key: string) => sent.filter((n) => n.dedupKey === key);

describe("runAlertCycle: threshold rules", () => {
  it("persists state for every evaluated scope and sends nothing while healthy", async () => {
    const { h, cycle } = harness();
    h.metrics = answerRate(0.99); h.sli = healthySli();
    const r = await cycle();
    expect(h.sent).toEqual([]);
    expect(h.states.has("obs:answer_rate_critical:eu")).toBe(true);
    expect([...h.states.keys()].filter((k) => k.startsWith("obs:burn:")).sort()).toEqual(["obs:burn:answer", "obs:burn:booking"]);
    expect(r.stateSaveFailures).toBe(0);
  });

  it("confirms before opening, pages + mirrors to chat once, honours the cooldown, re-notifies after it, resolves with hysteresis", async () => {
    const { h, cycle } = harness();
    h.metrics = answerRate(0.5); h.sli = healthySli();
    await cycle();
    expect(h.sent).toEqual([]); // 1st breach: pending only
    await cycle();
    const open = byKey(h.sent, "obs:answer_rate_critical");
    expect(open.map((n) => `${n.channel}:${n.kind}`).sort()).toEqual(["pagerduty:trigger", "slack:trigger"]);
    expect(h.opened.some((i) => i.component === "voice-ai")).toBe(true);
    await cycle();
    expect(byKey(h.sent, "obs:answer_rate_critical")).toEqual([]); // inside the SEV1 30-minute cooldown
    await cycle(31);
    expect(byKey(h.sent, "obs:answer_rate_critical").some((n) => n.channel === "pagerduty" && n.kind === "trigger")).toBe(true);
    h.metrics = answerRate(0.99);
    await cycle(); await cycle();
    expect(byKey(h.sent, "obs:answer_rate_critical")).toEqual([]); // 2 of 3 healthy evaluations
    await cycle();
    expect(byKey(h.sent, "obs:answer_rate_critical").some((n) => n.channel === "pagerduty" && n.kind === "resolve")).toBe(true);
    expect(h.resolved.some((i) => i.dedupeKey === "obs:answer_rate_critical:eu")).toBe(true);
  });

  it("a milder rule stays silent while a more severe rule on the same metric+scope is firing", async () => {
    const { h, cycle } = harness();
    h.metrics = answerRate(0.5); h.sli = healthySli();
    const all: RoutedNotification[] = [];
    for (let i = 0; i < 4; i++) { await cycle(); all.push(...h.sent); }
    expect(byKey(all, "obs:answer_rate_warn")).toEqual([]);
    expect(byKey(all, "obs:answer_rate_critical").length).toBeGreaterThan(0);
  });

  it("a failed trigger delivery is retried on the next cycle", async () => {
    const { h, cycle } = harness();
    h.metrics = answerRate(0.5); h.sli = healthySli();
    await cycle();
    h.failDeliveries = true;
    const r = await cycle();
    expect(r.deliveryFailures).toBeGreaterThan(0);
    h.failDeliveries = false;
    await cycle();
    expect(byKey(h.sent, "obs:answer_rate_critical").some((n) => n.channel === "pagerduty" && n.kind === "trigger")).toBe(true);
  });

  it("a failed resolve delivery keeps the alert firing so the resolve is retried", async () => {
    const { h, cycle } = harness();
    h.metrics = answerRate(0.5); h.sli = healthySli();
    await cycle(); await cycle();
    h.metrics = answerRate(0.99);
    await cycle(); await cycle();
    h.failDeliveries = true;
    await cycle(); // 3rd healthy evaluation: resolve is due but cannot be delivered
    expect(h.states.get("obs:answer_rate_critical:eu")?.phase).toBe("firing");
    h.failDeliveries = false;
    await cycle();
    expect(byKey(h.sent, "obs:answer_rate_critical").some((n) => n.channel === "pagerduty" && n.kind === "resolve")).toBe(true);
    expect(h.states.get("obs:answer_rate_critical:eu")?.phase).toBe("ok");
  });

  it("page budget: SEV2 pages degrade to chat once the hourly budget is used", async () => {
    const { h, cycle } = harness({ pages: 6 });
    h.metrics = [{ metric: "provider_error_rate", scope_key: "llm:acme", value: 0.5, samples: 100 }]; h.sli = healthySli();
    await cycle(); await cycle();
    const n = byKey(h.sent, "obs:provider_error_high");
    expect(n.length).toBeGreaterThan(0);
    expect(n.every((x) => x.channel === "slack")).toBe(true);
  });

  it("maintenance '*' mutes notifications but state keeps tracking", async () => {
    const { h, cycle } = harness({ maintenance: [{ scope_key: "*", rule_key: null }] });
    h.metrics = answerRate(0.5); h.sli = burningSli();
    await cycle(); await cycle(); await cycle();
    expect(h.sent).toEqual([]);
    expect(h.states.get("obs:answer_rate_critical:eu")?.phase).toBe("firing");
  });
});

describe("runAlertCycle: real-traffic burn-rate SLOs", () => {
  it("pages a fast burn once, opens a status incident, and stays quiet inside the cooldown", async () => {
    const { h, cycle } = harness();
    h.sli = burningSli();
    await cycle();
    const n = byKey(h.sent, "obs:burn:answer");
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ channel: "pagerduty", kind: "trigger", severity: "SEV2" });
    expect(h.opened.map((i) => i.dedupeKey)).toContain("obs:burn:answer");
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")).toEqual([]);
  });

  it("re-notifies a still-burning SLO after the SEV2 cooldown (120 min)", async () => {
    const { h, cycle } = harness();
    h.sli = burningSli();
    await cycle();
    await cycle(119);
    expect(byKey(h.sent, "obs:burn:answer")).toEqual([]);
    await cycle(2);
    const n = byKey(h.sent, "obs:burn:answer");
    expect(n).toHaveLength(1);
    expect(n[0].summary).toMatch(/^Still burning/);
    expect(h.states.get("obs:burn:answer")?.notifications).toBe(2);
  });

  it("adopts a firing state written before re-notify existed instead of paging at deploy time", async () => {
    const { h, cycle } = harness();
    h.sli = burningSli();
    h.states.set("obs:burn:answer", { ...EMPTY_STATE, phase: "firing" });
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")).toEqual([]);
    expect(h.states.get("obs:burn:answer")?.lastNotifiedAt).not.toBeNull();
  });

  it("escalates a SEV3 burn to a SEV2 page immediately", async () => {
    const { h, cycle } = harness();
    h.sli = minorOnlySli();
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")[0]).toMatchObject({ channel: "slack", severity: "SEV3" });
    h.sli = burningSli();
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")[0]).toMatchObject({ channel: "pagerduty", severity: "SEV2" });
  });

  it("resolves after a clean hour and closes the status incident", async () => {
    const { h, cycle } = harness();
    h.sli = burningSli();
    await cycle();
    h.sli = healthySli();
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")[0]).toMatchObject({ kind: "resolve" });
    expect(h.resolved.map((i) => i.dedupeKey)).toContain("obs:burn:answer");
    expect(h.states.get("obs:burn:answer")?.phase).toBe("ok");
  });

  it("a lost resolve keeps the SLO firing so the resolve is retried", async () => {
    const { h, cycle } = harness();
    h.sli = burningSli();
    await cycle();
    h.sli = healthySli();
    h.failDeliveries = true;
    await cycle();
    expect(h.states.get("obs:burn:answer")?.phase).toBe("firing");
    h.failDeliveries = false;
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")[0]).toMatchObject({ kind: "resolve" });
  });

  it("a lost first page is retried as a fresh trigger", async () => {
    const { h, cycle } = harness();
    h.sli = burningSli();
    h.failDeliveries = true;
    await cycle();
    expect(h.states.get("obs:burn:answer")?.phase).toBe("ok");
    h.failDeliveries = false;
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")[0]).toMatchObject({ kind: "trigger" });
  });

  it("a maintenance window with rule_key 'burn:<slo>' mutes that SLO only, and it opens fresh afterwards", async () => {
    const { h, cycle } = harness({ maintenance: [{ scope_key: "*", rule_key: "burn:answer" }] });
    h.sli = burningSli();
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")).toEqual([]);
    expect(h.opened).toEqual([]);
    expect(h.states.get("obs:burn:answer")?.phase).toBe("ok");
    h.maintenance = [];
    await cycle();
    expect(byKey(h.sent, "obs:burn:answer")).toHaveLength(1);
  });
});

describe("runAlertCycle: resilience", () => {
  it("one failed state save does not skip the other saves and is reported", async () => {
    const { h, cycle } = harness();
    h.metrics = answerRate(0.99); h.sli = healthySli();
    h.failSaveFor.add("obs:answer_rate_critical:eu");
    const r = await cycle();
    expect(r.stateSaveFailures).toBe(1);
    expect(h.states.has("obs:burn:booking")).toBe(true);
  });

  it("a status-page outage does not abort the cycle: notifications go out and state is persisted", async () => {
    const { h, cycle } = harness();
    h.metrics = answerRate(0.5); h.sli = healthySli();
    h.failIncidents = true;
    await cycle();
    const r = await cycle();
    expect(r.incidentFailures).toBeGreaterThan(0);
    expect(byKey(h.sent, "obs:answer_rate_critical").length).toBeGreaterThan(0);
    expect(h.states.get("obs:answer_rate_critical:eu")?.phase).toBe("firing");
  });
});

describe("alert contract", () => {
  it("every runbook linked from a rule or SLO exists in the repo", () => {
    const paths = [...DEFAULT_RULES.map((r) => r.runbook), ...REAL_SLOS.map((s) => s.runbook)];
    for (const p of new Set(paths)) expect(existsSync(new URL(`../../../../${p}`, import.meta.url)), p).toBe(true);
  });
});
