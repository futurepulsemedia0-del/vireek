// Static guard for vapi-webhook/index.ts. Edge functions are not type-checked by the app build, so a dangling identifier,
// a duplicated import or a lost brace only shows up as a 500 on a live call. This test runs the TypeScript checker
// (no module resolution, no emit) and fails on the structural error classes that break the module at load time or on the
// assistant-request path, plus on the caller-context contract (see docs/voice/caller-context.md).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const FILE = fileURLToPath(new URL("./index.ts", import.meta.url));
const SOURCE = readFileSync(FILE, "utf8");

// 2304 cannot find name, 2300 duplicate identifier, 2451 redeclared block-scoped variable,
// 2392/2393 duplicate overload/implementation, 2528 multiple default exports.
const STRUCTURAL = new Set([2304, 2300, 2451, 2392, 2393, 2528]);

function structuralProblems(): string[] {
  const program = ts.createProgram([FILE], {
    noResolve: true,
    noEmit: true,
    allowImportingTsExtensions: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  });
  const sf = program.getSourceFile(FILE);
  const syntax = program.getSyntacticDiagnostics(sf);
  const semantic = program.getSemanticDiagnostics(sf);
  return [...syntax, ...semantic]
    .filter((d) => d.code < 2000 || STRUCTURAL.has(d.code)) // 1xxx = syntax errors
    .map((d) => ({ d, msg: ts.flattenDiagnosticMessageText(d.messageText, "\n") }))
    .filter(({ msg }) => !msg.includes("'Deno'")) // Deno global is provided by the edge runtime
    .map(({ d, msg }) => `L${sf ? sf.getLineAndCharacterOfPosition(d.start ?? 0).line + 1 : "?"} TS${d.code} ${msg}`);
}

describe("vapi-webhook/index.ts static structure", () => {
  it("has no syntax errors, dangling identifiers, duplicate imports or misplaced braces", () => {
    expect(structuralProblems()).toEqual([]);
  }, 60_000);
});

describe("vapi-webhook/index.ts caller-context contract", () => {
  it("builds {{caller_context}} only through resolveCallerBundle", () => {
    expect(SOURCE).toContain("resolveCallerBundle(");
    expect(SOURCE).toMatch(/caller_context:\s*callerContext,/);
    expect(SOURCE).toContain("const callerContext = callerBundle.callerContext;");
  });
  it("no longer contains the caller-ID-only name/warranty builder or the legacy merge", () => {
    expect(SOURCE).not.toContain("buildCallerContextVariable");
    expect(SOURCE).not.toContain("mergeCallerContext");
    expect(SOURCE).not.toContain('startsWith("Returning caller")');
  });
  it("does not describe caller-ID greeting by last job / warranty any more", () => {
    expect(SOURCE).not.toContain("know their last job/warranty status");
  });
  it("reads customer type and memory only through the phone_key RPC loader", () => {
    expect(SOURCE).toContain("createPhoneContextLoader(");
    expect(SOURCE).not.toContain("buildCustomerTypeContextVariable");
    expect(SOURCE).not.toContain("buildCustomerMemoryContextVariable");
    // Scoped to the pre-call handler: the tool handlers (billing, reschedule, membership) keep their own exact-match rules.
    const start = SOURCE.indexOf("async function handleAssistantRequest(");
    expect(start).toBeGreaterThan(-1);
    const next = SOURCE.indexOf("\nasync function ", start + 10);
    const body = SOURCE.slice(start, next === -1 ? undefined : next);
    expect(body).not.toMatch(/customer_phone|\.from\("customer_memory"\)|\.from\("jobs"\)/);
  });
  it("the RPC name and argument names used by the loader exist in the migration", () => {
    const loader = readFileSync(fileURLToPath(new URL("../_shared/caller-context/phoneContext.ts", import.meta.url)), "utf8");
    const migration = readFileSync(
      fileURLToPath(new URL("../../migrations/20290404000000_voice_caller_phone_context.sql", import.meta.url)),
      "utf8",
    );
    expect(loader).toContain('"voice_caller_phone_context", { p_owner: ownerId, p_phone: phone }');
    expect(migration).toContain("FUNCTION public.voice_caller_phone_context(p_owner uuid, p_phone text)");
    expect(migration).toMatch(/GRANT EXECUTE ON FUNCTION public\.voice_caller_phone_context\(uuid, text\) TO service_role;/);
    expect(migration).toMatch(/REVOKE ALL ON FUNCTION public\.voice_caller_phone_context\(uuid, text\) FROM PUBLIC, anon, authenticated;/);
  });
  it("logs the caller-context decision without phone number or name", () => {
    const i = SOURCE.indexOf('logEvent("assistant_request_caller_context"');
    expect(i).toBeGreaterThan(-1);
    const call = SOURCE.slice(i, SOURCE.indexOf("});", i));
    expect(call).not.toMatch(/callerNumber|customer_name|caller_name|identity\.name/);
  });
});
