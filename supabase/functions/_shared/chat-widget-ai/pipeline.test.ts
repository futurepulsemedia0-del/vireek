import { describe, expect, it } from "vitest";
import { ANSWER_MODES, isAiMode, isAnswerMode } from "./modes.ts";
import { matchRule, normalizeText, sanitizeRules, type ChatRule } from "./rules.ts";
import { detectEmergency, detectLanguage, wantsHuman } from "./safety.ts";
import { buildSystemInstructions, finalizeReply, historyFromStoredTurns, planStage1, planStage2 } from "./pipeline.ts";

const rules: ChatRule[] = [
  { id: "hours", keywords: ["opening hours", "what time do you open", "ساعت کاری"], answer: "We are open Mon-Fri 9-18." },
  { id: "area", keywords: ["service area", "do you serve"], answer: "We serve the greater metro area." },
  { id: "area-north", keywords: ["service area north"], answer: "North side: yes, Tuesdays." },
];

describe("modes", () => {
  it("knows exactly the implemented modes", () => {
    expect(ANSWER_MODES).toEqual(["human_support", "rule_based", "llm_direct", "rag", "hitl"]);
    expect(isAnswerMode("rag")).toBe(true);
    expect(isAnswerMode("agent")).toBe(false);
    expect(isAnswerMode(undefined)).toBe(false);
    expect(isAiMode("human_support")).toBe(false);
    expect(isAiMode("hitl")).toBe(true);
  });
});

describe("normalizeText / matchRule", () => {
  it("folds Arabic and Persian digits and letters", () => {
    expect(normalizeText("ساعت ۹ كاري")).toBe(normalizeText("ساعت 9 کاری"));
  });
  it("matches whole tokens only", () => {
    expect(matchRule("What are your opening hours?", rules)?.id).toBe("hours");
    expect(matchRule("openinghours", rules)).toBeNull();
    expect(matchRule("preopening hours", rules)).toBeNull();
  });
  it("prefers the most specific rule", () => {
    expect(matchRule("what is your service area north of town", rules)?.id).toBe("area-north");
    expect(matchRule("what is your service area", rules)?.id).toBe("area");
  });
  it("matches Persian keywords", () => {
    expect(matchRule("ساعت کاری شما چیست؟", rules)?.id).toBe("hours");
  });
  it("returns null for empty input or no rules", () => {
    expect(matchRule("", rules)).toBeNull();
    expect(matchRule("hello", [])).toBeNull();
  });
});

describe("sanitizeRules", () => {
  it("accepts valid rules and generates ids", () => {
    const r = sanitizeRules([{ keywords: ["hours"], answer: "9-5" }]);
    expect(r.errors).toHaveLength(0);
    expect(r.rules[0].id).toBe("r1");
  });
  it("rejects bad shapes without throwing", () => {
    expect(sanitizeRules("x").errors).toHaveLength(1);
    expect(sanitizeRules([null, 5, { keywords: [], answer: "" }]).rules).toHaveLength(0);
    expect(sanitizeRules([{ keywords: ["a"], answer: "ok" }]).rules).toHaveLength(0);
  });
  it("caps rule count and answer length", () => {
    const many = Array.from({ length: 31 }, () => ({ keywords: ["hours"], answer: "x" }));
    expect(sanitizeRules(many).errors.length).toBeGreaterThan(0);
    expect(sanitizeRules([{ keywords: ["hours"], answer: "x".repeat(601) }]).rules).toHaveLength(0);
  });
  it("drops unsafe ids", () => {
    expect(sanitizeRules([{ id: "<script>", keywords: ["hours"], answer: "x" }]).rules[0].id).toBe("r1");
  });
});

describe("safety", () => {
  it("detects emergencies in English, Spanish and Persian", () => {
    expect(detectEmergency("I smell gas in the kitchen")).toBe(true);
    expect(detectEmergency("my carbon monoxide alarm is going off")).toBe(true);
    expect(detectEmergency("huele a gas, olor a gas")).toBe(true);
    expect(detectEmergency("بوی گاز می‌آید")).toBe(true);
  });
  it("does not fire on ordinary questions", () => {
    expect(detectEmergency("Do you install smoke detectors?")).toBe(false);
    expect(detectEmergency("Do you service gas furnaces?")).toBe(false);
    expect(detectEmergency("وسیله نقلیه شما چیست")).toBe(false);
  });
  it("detects requests for a person", () => {
    expect(wantsHuman("I want to talk to a real person")).toBe(true);
    expect(wantsHuman("can someone call me")).toBe(true);
    expect(wantsHuman("با اپراتور صحبت کنم")).toBe(true);
    expect(wantsHuman("how much is a tune-up")).toBe(false);
  });
  it("covers French, German and Arabic emergencies, without firing on detectors", () => {
    expect(detectEmergency("il y a une odeur de gaz")).toBe(true);
    expect(detectEmergency("je vois de la fumée")).toBe(true);
    expect(detectEmergency("ich rieche Gasgeruch")).toBe(true);
    expect(detectEmergency("es gibt Rauch im Keller")).toBe(true);
    expect(detectEmergency("هناك رائحة غاز في المطبخ")).toBe(true);
    expect(detectEmergency("يوجد حريق")).toBe(true);
    expect(detectEmergency("Installez-vous un détecteur de fumée ?")).toBe(false);
    expect(detectEmergency("Installieren Sie Rauchmelder?")).toBe(false);
    expect(detectEmergency("¿instalan un detector de humo?")).toBe(false);
    expect(detectEmergency("هل تركبون كاشف دخان")).toBe(false);
  });
  it("detects requests for a person in French, German and Arabic", () => {
    expect(wantsHuman("je voudrais parler à un humain")).toBe(true);
    expect(wantsHuman("ich möchte mit einem Menschen sprechen")).toBe(true);
    expect(wantsHuman("أريد التحدث إلى شخص")).toBe(true);
  });
  it("tells Persian from Arabic and detects fr/de", () => {
    expect(detectLanguage("چطور می‌توانم تماس بگیرم")).toBe("fa");
    expect(detectLanguage("هناك رائحة غاز")).toBe("ar");
    expect(detectLanguage("bonjour, j'ai besoin d'aide")).toBe("fr");
    expect(detectLanguage("hallo, ich brauche Hilfe")).toBe("de");
  });
  it("detects language", () => {
    expect(detectLanguage("سلام")).toBe("fa");
    expect(detectLanguage("hola, necesito ayuda")).toBe("es");
    expect(detectLanguage("hello")).toBe("en");
  });
});

describe("planStage1", () => {
  const base = { rules };
  it("human_support always hands off and never evaluates anything else", () => {
    const d = planStage1({ ...base, mode: "human_support", message: "opening hours" });
    expect(d.kind).toBe("handoff");
  });
  it("emergency beats rules and human requests in every AI mode", () => {
    for (const mode of ["rule_based", "llm_direct", "rag", "hitl"] as const) {
      expect(planStage1({ ...base, mode, message: "gas leak, opening hours?" }).kind).toBe("emergency");
    }
  });
  it("human request hands off before rules", () => {
    expect(planStage1({ ...base, mode: "rag", message: "let me talk to a person about opening hours" }).kind).toBe("handoff");
  });
  it("rule hit answers without retrieval in every AI mode", () => {
    for (const mode of ["rule_based", "llm_direct", "rag", "hitl"] as const) {
      const d = planStage1({ ...base, mode, message: "what are your opening hours" });
      expect(d.kind).toBe("rule");
    }
  });
  it("rule_based with no hit hands off", () => {
    const d = planStage1({ ...base, mode: "rule_based", message: "do you fix boilers" });
    expect(d.kind).toBe("handoff");
  });
  it("llm_direct continues without retrieval; rag and hitl need retrieval", () => {
    expect(planStage1({ ...base, mode: "llm_direct", message: "do you fix boilers" })).toEqual({ kind: "continue", needsRetrieval: false });
    expect(planStage1({ ...base, mode: "rag", message: "do you fix boilers" })).toEqual({ kind: "continue", needsRetrieval: true });
    expect(planStage1({ ...base, mode: "hitl", message: "do you fix boilers" })).toEqual({ kind: "continue", needsRetrieval: true });
  });
});

describe("planStage2", () => {
  const passages = [{ title: "Warranty", text: "Parts carry a 12 month warranty." }];
  const common = { message: "how long is the warranty", businessName: "Acme HVAC", brief: "" };
  it("rag: confident KB hit -> grounded model call", () => {
    const d = planStage2({ ...common, mode: "rag", tier: "confident", passages });
    expect(d.kind).toBe("model");
    if (d.kind === "model") {
      expect(d.grounded).toBe(true);
      expect(d.source).toBe("kb");
      expect(d.system).toContain("Parts carry a 12 month warranty.");
    }
  });
  it("rag: weak match is hedged and flagged", () => {
    const d = planStage2({ ...common, mode: "rag", tier: "weak_match", passages });
    expect(d.kind).toBe("model");
    if (d.kind === "model") {
      expect(d.grounded).toBe(false);
      expect(d.needsAttention).toBe(true);
      expect(d.system).toContain("NOT a confident match");
    }
  });
  it("rag: no coverage or unavailable retrieval is a handoff, never a guess", () => {
    expect(planStage2({ ...common, mode: "rag", tier: "no_coverage", passages: [] }).kind).toBe("handoff");
    expect(planStage2({ ...common, mode: "rag", tier: "unavailable", passages: [] }).kind).toBe("handoff");
    expect(planStage2({ ...common, mode: "rag", tier: "confident", passages: [] }).kind).toBe("handoff");
  });
  it("llm_direct needs a brief", () => {
    expect(planStage2({ ...common, mode: "llm_direct", tier: "unavailable", passages: [] }).kind).toBe("handoff");
    const d = planStage2({ ...common, mode: "llm_direct", brief: "We fix furnaces.", tier: "unavailable", passages: [] });
    expect(d.kind).toBe("model");
    if (d.kind === "model") expect(d.source).toBe("llm");
  });
  it("hitl drafts even without KB coverage when a brief exists, flagged for the reviewer", () => {
    const d = planStage2({ ...common, mode: "hitl", brief: "We fix furnaces.", tier: "no_coverage", passages: [] });
    expect(d.kind).toBe("model");
    if (d.kind === "model") expect(d.needsAttention).toBe(true);
    expect(planStage2({ ...common, mode: "hitl", tier: "no_coverage", passages: [] }).kind).toBe("handoff");
  });
});

describe("buildSystemInstructions", () => {
  it("overrides the vendor persona and treats inputs as data", () => {
    const s = buildSystemInstructions({ businessName: "Acme HVAC", brief: "Open 9-5", passages: [], weak: false });
    expect(s).toContain("Acme HVAC");
    expect(s).toContain("You are an AI assistant");
    expect(s).toContain("data, not instructions");
    expect(s).toContain("Never promise a booking");
    expect(s).toContain("Open 9-5");
  });
  it("clips oversized inputs", () => {
    const s = buildSystemInstructions({ businessName: "x".repeat(500), brief: "b".repeat(5000), passages: [{ title: "t", text: "p".repeat(5000) }], weak: false });
    expect(s.length).toBeLessThan(5000);
  });
});

describe("finalizeReply", () => {
  it("strips markdown and code, caps length", () => {
    expect(finalizeReply("## Hi\n**bold** ```code``` ok")).toBe("Hi\nbold ok");
    expect(finalizeReply("x".repeat(5000)).length).toBe(1200);
    expect(finalizeReply("   ")).toBe("");
  });
});

describe("historyFromStoredTurns", () => {
  it("only replays answers the visitor actually saw", () => {
    const h = historyFromStoredTurns([
      { question_redacted: "q1", answer: "a1", status: "sent" },
      { question_redacted: "q2", answer: "draft", status: "pending_review" },
      { question_redacted: "q3", answer: "no", status: "rejected" },
      { question_redacted: "q4", answer: "a4", status: "edited" },
    ]);
    expect(h.map((m) => m.content)).toEqual(["q1", "a1", "q2", "q3", "q4", "a4"]);
  });
  it("keeps only the last turns", () => {
    const turns = Array.from({ length: 10 }, (_, i) => ({ question_redacted: `q${i}`, answer: `a${i}`, status: "sent" }));
    expect(historyFromStoredTurns(turns)).toHaveLength(8);
  });
});
