#!/usr/bin/env node
// scripts/ai-governance/gen-model-cards.mjs
//
// Model cards for every LLM / embedding / STT / TTS / voice-platform vendor the code talks to.
// It only MEASURES THIS REPOSITORY. It never invents vendor facts, regions, prices, retention or training terms.
//
//   node scripts/ai-governance/gen-model-cards.mjs           write / refresh docs/ai/model-cards/*.md and README.md
//   node scripts/ai-governance/gen-model-cards.mjs --check   CI mode (read-only): exit 1 when a card is missing or stale,
//                                                            an anchored fact no longer exists in code, or a vendor the
//                                                            inventory detects has no card
//   node scripts/ai-governance/gen-model-cards.mjs --json    print the computed model (no files written)
//
// How a card is built:
//   * The block between <!-- BEGIN GENERATED:scan --> and <!-- END GENERATED:scan --> is rewritten on every run.
//   * Everything outside that block (owner, region, contract terms, eval results, change log) is human-owned and is
//     NEVER overwritten. A new card starts with TODO(owner) / TODO(counsel) in those cells.
//   * "Anchored facts" below are statements a reviewer verified in source. Each one carries a file and a pattern; if the
//     pattern is no longer found the run FAILS, so a card cannot keep describing code that has changed.
//
// What this does NOT prove: production configuration, vendor-side settings (for example the STT / LLM chosen inside a Vapi
// assistant), contract terms, regions, or evaluation results. NOT legal advice; makes no compliance claim.
//
// Reuses the scanner of scripts/ai-governance/inventory.mjs (same provider catalogue, same exclusions).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDERS, REGISTRY_TS, scanRepo, stripComments } from './inventory.mjs';

export const CARDS_DIR = 'docs/ai/model-cards';
export const INDEX_PATH = `${CARDS_DIR}/README.md`;
export const BEGIN = '<!-- BEGIN GENERATED:scan -->';
export const END = '<!-- END GENERATED:scan -->';
const ADAPTERS = 'supabase/functions/_shared/ai-core/providers';
const AI_CORE = 'supabase/functions/_shared/ai-core';

/** Headings every card must keep (checked in --check, so a hand edit cannot silently drop one). */
export const REQUIRED_HEADINGS = [
  '## 5. Region and residency (human-confirmed)',
  '## 6. Vendor terms (retention, training, sub-processing)',
  '## 7. Evaluation results',
  '## 8. Known issues and incidents',
  '## 9. Change log',
];

// ---------------------------------------------------------------------------------------------
// Facts that are true of the shared AI gateway (ai-core) and therefore of every provider routed through it.
// ---------------------------------------------------------------------------------------------
const GATEWAY_FACTS = [
  { section: 'data', text: 'Input guardrails (prompt-injection patterns) run on every message before the provider call.', file: `${AI_CORE}/index.ts`, re: 'runInputGuardrails\\(sec\\?\\.messages \\?\\? opts\\.messages' },
  { section: 'data', text: 'Output guardrails block identity leaks and redact card-number-shaped and SSN-shaped strings.', file: `${AI_CORE}/guardrails.ts`, re: 'text = redactPii\\(text\\)' },
  { section: 'data', text: 'The AI Security layer (PII vault, per-account provider allow-list) is opt-in per call site: it runs only when the caller passes `security`.', file: `${AI_CORE}/index.ts`, re: 'opts\\.security \\? await secureInput' },
  { section: 'data', text: 'Response caching is opt-in, needs temperature 0 and an account id, and is scoped to that account.', file: `${AI_CORE}/responseCache.ts`, re: 'Opt-in per call site' },
  { section: 'data', text: 'Every gateway call writes a usage row to `ai_usage_logs` (cost tracking). Table contents are not described here.', file: `${AI_CORE}/costTracking.ts`, re: 'ai_usage_logs' },
  { section: 'purpose', text: 'The shared identity prompt forbids claiming to be human when asked directly.', file: `${AI_CORE}/identity.ts`, re: 'Never claim to be human if asked directly' },
  { section: 'failure', text: 'A provider whose API key is not set is skipped without error.', file: `${AI_CORE}/router.ts`, re: 'adapter\\.isConfigured\\(\\)\\) continue' },
  { section: 'failure', text: 'TIMEOUT, RATE_LIMIT and PROVIDER_ERROR are retried once on the same provider; any other failure moves to the next provider.', file: `${AI_CORE}/router.ts`, re: 'RETRYABLE_CODES = new Set\\(\\["TIMEOUT", "RATE_LIMIT", "PROVIDER_ERROR"\\]\\)' },
  { section: 'failure', text: 'When every configured provider fails the router throws `ALL_PROVIDERS_FAILED`.', file: `${AI_CORE}/router.ts`, re: '"ALL_PROVIDERS_FAILED"' },
  { section: 'failure', text: 'Streaming: a provider is abandoned only before its first chunk; after that the stream ends with what was produced.', file: `${AI_CORE}/router.ts`, re: 'sentAnything' },
  { section: 'config', text: 'Per-task routes can be overridden at runtime by `AI_ROUTE_OVERRIDES_JSON` (or disabled by `AI_ROUTE_OVERRIDES_DISABLED=1`). The live override value is not visible in this repository.', file: `${AI_CORE}/registry.ts`, re: 'AI_ROUTE_OVERRIDES_JSON' },
];

const EVALS_GATEWAY = [
  `${AI_CORE}/evalHarness.ts`,
  `${AI_CORE}/guardrails.test.ts`,
  'eval/site-assistant.redteam.json',
  'eval/vertical-ai/baseline.json',
  'eval/emergency-golden/golden.test.mjs',
];
const EVALS_VOICE = [
  'eval/voice-redteam/harness.ts',
  'eval/voice-redteam/voice-redteam.redteam.ts',
  'eval/emergency-golden/golden.test.mjs',
  'docs/security/voice-redteam-playbook.md',
];

// ---------------------------------------------------------------------------------------------
// Vendor catalogue. `inventoryId` links to PROVIDERS in inventory.mjs. `kind` is a role label, not a claim about quality.
// ---------------------------------------------------------------------------------------------
export const CARD_VENDORS = [
  {
    id: 'gemini', slug: 'gemini', inventoryId: 'gemini', name: 'Google Gemini API', kind: 'LLM (text / JSON) with image and audio input',
    adapter: `${ADAPTERS}/gemini.ts`, gateway: true, hostRe: /googleapis\.com/, envRe: /^GEMINI_/, exit: 'docs/vendor-exit/gemini.md',
    evals: [...EVALS_GATEWAY, 'scripts/eval-voice-log.mjs', 'scripts/interpreter-eval.mjs'],
    facts: [
      { section: 'data', text: 'Audio from staff voice notes is sent as base64 `inline_data` (tribal-knowledge voice capture).', file: 'supabase/functions/tribal-knowledge-voice-capture/index.ts', re: 'inline_data: \\{ mime_type: audioMime' },
      { section: 'data', text: 'Audio is sent as base64 `inline_data` for voice-log extraction.', file: 'supabase/functions/voice-log-extract/index.ts', re: 'inline_data: \\{ mime_type: mimeFromExt\\(audioPath\\)' },
      { section: 'data', text: 'Receipt images are sent as base64 `inline_data` for expense OCR.', file: 'supabase/functions/expense-receipt-ocr/index.ts', re: 'inline_data: \\{ mime_type: mime' },
      { section: 'data', text: 'Property photos are sent as base64 `inline_data` for property vision analysis.', file: 'supabase/functions/property-vision-analyze/index.ts', re: 'inline_data: \\{ mime_type: ' },
      { section: 'config', text: 'The adapter accepts a pool of keys through `GEMINI_API_KEYS` (names only; values are never read by this scan).', file: `${ADAPTERS}/gemini.ts`, re: 'GEMINI_API_KEYS' },
      { section: 'config', text: 'First provider (priority 10) in the default and JSON routing chains.', file: `${AI_CORE}/registry.ts`, re: 'provider: "gemini", priority: 10' },
    ],
  },
  {
    id: 'groq', slug: 'groq', inventoryId: 'groq', name: 'Groq', kind: 'LLM (hosted open-weight model)',
    adapter: `${ADAPTERS}/groq.ts`, gateway: true, hostRe: /groq\.com/, envRe: /^GROQ_/, exit: 'docs/vendor-exit/groq.md', evals: EVALS_GATEWAY,
    facts: [{ section: 'config', text: 'Second provider (priority 20) in the default and JSON routing chains.', file: `${AI_CORE}/registry.ts`, re: 'provider: "groq", priority: 20' }],
  },
  {
    id: 'cerebras', slug: 'cerebras', inventoryId: 'cerebras', name: 'Cerebras', kind: 'LLM (hosted open-weight model)',
    adapter: `${ADAPTERS}/cerebras.ts`, gateway: true, hostRe: /cerebras\.ai/, envRe: /^CEREBRAS_/, exit: 'docs/vendor-exit/cerebras.md', evals: EVALS_GATEWAY,
    facts: [{ section: 'config', text: 'Third provider (priority 30) in the default and JSON routing chains.', file: `${AI_CORE}/registry.ts`, re: 'provider: "cerebras", priority: 30' }],
  },
  {
    id: 'cloudflare', slug: 'cloudflare-workers-ai', inventoryId: 'cloudflare', name: 'Cloudflare Workers AI', kind: 'LLM (hosted open-weight model)',
    adapter: `${ADAPTERS}/cloudflare.ts`, gateway: true, hostRe: /cloudflare\.com/, envRe: /^CLOUDFLARE_/, exit: 'docs/vendor-exit/cloudflare.md', evals: EVALS_GATEWAY,
    facts: [
      { section: 'config', text: 'Fourth provider (priority 40) in the default chain only.', file: `${AI_CORE}/registry.ts`, re: 'provider: "cloudflare", priority: 40' },
      { section: 'failure', text: 'Excluded from every JSON-mode chain because its models are not relied on to honour `response_format` json_object.', file: `${AI_CORE}/registry.ts`, re: 'e\\.provider !== "cloudflare"' },
    ],
  },
  {
    id: 'openrouter', slug: 'openrouter', inventoryId: 'openrouter', name: 'OpenRouter', kind: 'LLM router (last-resort fallback)',
    adapter: `${ADAPTERS}/openrouter.ts`, gateway: true, hostRe: /openrouter\.ai|vireek\.com/, envRe: /^OPENROUTER_/, exit: 'docs/vendor-exit/openrouter.md', evals: EVALS_GATEWAY,
    facts: [
      { section: 'config', text: 'Default model id is `openrouter/auto`: OpenRouter, not Vireek, selects the downstream model and its host. The model actually used per call is whatever the response reports.', file: `${ADAPTERS}/openrouter.ts`, re: 'DEFAULT_MODEL = "openrouter/auto"' },
      { section: 'data', text: 'Requests carry an `HTTP-Referer` header set to the Vireek site URL.', file: `${ADAPTERS}/openrouter.ts`, re: '"HTTP-Referer": "https://vireek\\.com"' },
      { section: 'config', text: 'Fifth and last provider (priority 50) in the default and JSON routing chains.', file: `${AI_CORE}/registry.ts`, re: 'provider: "openrouter", priority: 50' },
    ],
  },
  {
    id: 'anthropic', slug: 'anthropic', inventoryId: 'anthropic', name: 'Anthropic (Claude API)', kind: 'LLM',
    adapter: `${ADAPTERS}/anthropic.ts`, gateway: true, hostRe: /anthropic\.com/, envRe: /^ANTHROPIC_/, exit: 'docs/vendor-exit/anthropic.md', evals: EVALS_GATEWAY,
    facts: [
      { section: 'config', text: 'The adapter is registered in `ALL_ADAPTERS` but is not an entry of any static routing chain. Whether a runtime route override (`AI_ROUTE_OVERRIDES_JSON`) sends traffic to it is not visible in this repository: TODO(owner).', file: `${AI_CORE}/registry.ts`, re: 'anthropic: anthropicAdapter' },
      { section: 'data', text: 'The batch client calls the Anthropic API directly (outside the router).', file: `${AI_CORE}/batchClient.ts`, re: 'api\\.anthropic\\.com' },
      { section: 'config', text: 'Prompt caching is controlled by a cost flag.', file: `${ADAPTERS}/anthropic.ts`, re: 'promptCache' },
    ],
  },
  {
    id: 'cohere', slug: 'cohere', inventoryId: 'cohere', name: 'Cohere', kind: 'Embeddings (and a chat adapter)',
    adapter: `${ADAPTERS}/cohere.ts`, gateway: true, hostRe: /cohere\.com/, envRe: /^COHERE_/, exit: 'docs/vendor-exit/cohere.md', evals: EVALS_GATEWAY,
    facts: [
      { section: 'purpose', text: 'Cohere is the embedding provider for the knowledge / RAG layer.', file: `${AI_CORE}/registry.ts`, re: 'EMBEDDING_ADAPTER: EmbeddingProviderAdapter = cohereAdapter' },
      { section: 'config', text: 'The chat adapter is registered in `ALL_ADAPTERS` but is not an entry of any static routing chain.', file: `${AI_CORE}/registry.ts`, re: 'cohere: cohereAdapter' },
      { section: 'data', text: 'Knowledge search sends query text to the Cohere v2 embed endpoint (separately from the adapter, which uses v1).', file: 'supabase/functions/_shared/knowledge/search.ts', re: 'https://api\\.cohere\\.com/v2/embed' },
      { section: 'failure', text: 'Without a Cohere key, knowledge search silently runs in lexical-only mode instead of failing.', file: 'supabase/functions/_shared/knowledge/search.ts', re: 'lexical-only mode' },
    ],
  },
  {
    id: 'vapi', slug: 'vapi', inventoryId: 'vapi', name: 'Vapi (voice agent platform)', kind: 'Voice orchestration: telephony + STT + LLM + TTS',
    adapter: null, gateway: false, hostRe: /vapi\.ai/, envRe: /^VAPI_/, exit: 'docs/vendor-exit/vapi.md', evals: EVALS_VOICE,
    facts: [
      { section: 'purpose', text: 'Runs the AI phone assistant; calls are started through `POST https://api.vapi.ai/call` and events return to `vapi-webhook`.', file: 'supabase/functions/_shared/voice-engine/vapiEngine.ts', re: 'VAPI_CALL_URL = "https://api\\.vapi\\.ai/call"' },
      { section: 'data', text: 'The call-start plan decides per call whether the provider may record audio (`recordingEnabled`); in shadow mode it only logs, in enforce mode it blocks recording when consent is required.', file: 'supabase/functions/_shared/compliance/callStartPlan.ts', re: 'enforce = also block recording when consent is required' },
      { section: 'data', text: 'The inbound first message sent to Vapi is the AI-disclosure sentence followed by the greeting.', file: 'supabase/functions/vapi-webhook/index.ts', re: 'firstMessage: disclosurePlan \\?' },
      { section: 'data', text: 'The synthetic audit caller disables recording (`recordingEnabled: false`).', file: 'supabase/functions/_shared/audit/script.ts', re: 'recordingEnabled: false' },
      { section: 'config', text: 'Catalogue voices map to Vapi-hosted voices; a custom voice id is sent with provider `11labs`.', file: 'supabase/functions/_shared/voice/voiceOverride.ts', re: 'VAPI_ELEVENLABS_PROVIDER = "11labs"' },
      { section: 'failure', text: 'If the disclosure plan cannot be built (`planDisclosure` returns null; the ledger is best-effort and never throws) the first message is sent WITHOUT the disclosure sentence.', file: 'supabase/functions/_shared/ai-disclosure/ledger.ts', re: 'Everything here is best-effort and NEVER throws' },
      { section: 'failure', text: 'Disclosure outcome is recorded at end of call, and a drift scan compares the stored script with the live first message.', file: 'supabase/functions/ai-disclosure-drift-scan/index.ts', re: 'compareDisclosureToFirstMessage' },
      { section: 'failure', text: 'The voice-resilience layer has one voice-engine adapter, for Vapi (`vapiEngine`); its other adapters are carrier and SMS ports.', file: 'supabase/functions/_shared/voice-resilience/adapters.ts', re: 'export function vapiEngine' },
      { section: 'failure', text: 'A carrier-forwarding / missed-call guard exists for outages of the voice engine.', file: 'supabase/functions/_shared/voice-resilience/missedCallGuard.ts', re: 'export (async )?function' },
    ],
    manualNote: 'The STT provider/model, the live-assistant LLM and the TTS provider/model are configured INSIDE Vapi, not in this repository. Record them from the Vapi dashboard in section 5.',
    transcriberScan: true,
  },
  {
    id: 'elevenlabs', slug: 'elevenlabs', inventoryId: 'elevenlabs', name: 'ElevenLabs', kind: 'TTS, STT (Scribe) and voice cloning',
    adapter: null, gateway: false, hostRe: /elevenlabs\.io/, envRe: /^(ELEVENLABS_|TTS_|SARAH_VOICE_ID)/, exit: 'docs/vendor-exit/elevenlabs.md', evals: EVALS_VOICE,
    facts: [
      { section: 'purpose', text: 'Text-to-speech for voice briefs and previews.', file: 'supabase/functions/_shared/voice/tts.ts', re: 'export async function synthesize' },
      { section: 'config', text: 'STT model `scribe_v1` is used to check a spoken liveness phrase during voice-clone onboarding.', file: 'supabase/functions/clone-voice/index.ts', re: 'append\\("model_id", "scribe_v1"\\)' },
      { section: 'data', text: 'The uploaded voice sample (audio) is sent to the voice-cloning endpoint `/v1/voices/add`.', file: 'supabase/functions/clone-voice/index.ts', re: '/v1/voices/add' },
      { section: 'data', text: 'Voice cloning requires a stored consent record and a spoken liveness phrase.', file: 'supabase/functions/clone-voice/index.ts', re: 'liveness_phrase' },
      { section: 'data', text: 'Delete-and-verify-gone routines exist for cloned voices (retention sweep, account deletion, erasure adapters).', file: 'supabase/functions/_shared/voice-clone/purge.ts', re: 'verifyGone' },
      { section: 'config', text: 'Used as a Vapi voice provider when a custom voice id is set (provider `11labs`).', file: 'supabase/functions/_shared/voice/voiceOverride.ts', re: 'VAPI_ELEVENLABS_PROVIDER = "11labs"' },
    ],
  },
  {
    id: 'openai', slug: 'openai-via-vapi', inventoryId: null, name: 'OpenAI (selected through Vapi model config)', kind: 'LLM for synthetic test callers',
    adapter: null, gateway: false, hostRe: /openai\.com/, envRe: /^OVB_CALLER_/, exit: null, evals: [],
    files: ['supabase/functions/_shared/audit/script.ts', 'supabase/functions/_shared/ovb/runtime.ts'],
    facts: [
      { section: 'purpose', text: 'Powers the synthetic phone caller used by the audit feature (outbound test calls to a business).', file: 'supabase/functions/_shared/audit/script.ts', re: 'export function buildVapiAuditCall' },
      { section: 'purpose', text: 'Powers the role-playing caller used by the OVB benchmark runs.', file: 'supabase/functions/_shared/ovb/runtime.ts', re: 'You are role-playing a phone caller' },
      { section: 'config', text: 'The audit caller assistant defaults to model provider `openai`, model `gpt-4o-mini`.', file: 'supabase/functions/_shared/audit/script.ts', re: 'i\\.model\\?\\.provider \\?\\? "openai"' },
      { section: 'config', text: 'The OVB caller assistant defaults to provider `openai`, model `gpt-4o-mini`, overridable by `OVB_CALLER_MODEL_PROVIDER` / `OVB_CALLER_MODEL`.', file: 'supabase/functions/_shared/ovb/runtime.ts', re: 'OVB_CALLER_MODEL_PROVIDER' },
      { section: 'data', text: 'The model sees a role-play script and the other party\'s speech; the audit caller disables recording.', file: 'supabase/functions/_shared/audit/script.ts', re: 'recordingEnabled: false' },
    ],
    note: 'OpenAI is reached only as a model provider NAME inside a Vapi assistant payload; no OpenAI host or key is called from this repository, so the inventory scan does not see it (see the generated "Inventory blind spot" line).',
    blindSpotProvider: 'openai',
  },
  {
    id: 'browser-speech', slug: 'browser-web-speech', inventoryId: 'browser-speech', name: 'Browser Web Speech API', kind: 'STT (SpeechRecognition) and TTS (speechSynthesis) in the visitor\'s browser',
    adapter: null, gateway: false, hostRe: /^$/, envRe: /^$/, exit: null, evals: [],
    facts: [],
    note: 'There is no Vireek-side vendor, key or request. Which company processes the audio is decided by the user\'s browser and operating system and may differ per user.',
  },
];

// ---------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;
/** Blank out comments but keep every newline and character position, so line numbers stay true to the file. */
export function maskComments(src) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  return src.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:\\'"`])(\/\/.*)$/gm, (m, a, b) => a + ' '.repeat(b.length));
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const uniq = (a) => [...new Set(a)];
const fn = (file) => file.replace(/^supabase\/functions\//, '').replace(/\/index\.ts$/, '');
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/** Facts found in ONE source file: model constants, env var names, hosts, timeouts. Names only, never values of secrets. */
export function extractConfig(rawSrc, vendor) {
  const code = maskComments(rawSrc);
  const models = [];
  for (const m of code.matchAll(/\b(?:const|let)\s+(DEFAULT_[A-Z_]*MODEL)\s*=\s*["'`]([^"'`]+)["'`]/g)) models.push({ name: m[1], value: m[2] });
  for (const m of code.matchAll(/(?:Deno\.env\.get|process\.env\.)\(?\s*["']?([A-Z0-9_]*MODEL[A-Z0-9_]*)["']?\s*\)?\s*(?:\|\||\?\?)\s*["']([^"']+)["']/g)) models.push({ name: m[1], value: m[2] });
  const envs = [];
  for (const m of code.matchAll(/Deno\.env\.get\(\s*["']([A-Z0-9_]+)["']\s*\)/g)) envs.push(m[1]);
  for (const m of code.matchAll(/process\.env\.([A-Z0-9_]+)/g)) envs.push(m[1]);
  const hosts = [];
  for (const m of code.matchAll(/https?:\/\/([a-z0-9][a-z0-9.\-]*\.[a-z]{2,})/gi)) hosts.push(m[1].toLowerCase());
  const timeouts = [];
  for (const m of code.matchAll(/timeoutMs\s*\?\?\s*([\d_]+)/g)) timeouts.push(Number(m[1].replace(/_/g, '')));
  for (const m of code.matchAll(/AbortSignal\.timeout\(\s*([\d_]+)\s*\)/g)) timeouts.push(Number(m[1].replace(/_/g, '')));
  return {
    models,
    envs: uniq(envs).filter((e) => vendor.envRe.test(e)),
    hosts: uniq(hosts).filter((h) => vendor.hostRe.test(h)),
    timeouts,
  };
}

/** Verify anchored facts against source. Returns { ok: [...], broken: [{fact, reason}] }. */
export function verifyFacts(facts, readFile) {
  const ok = [];
  const broken = [];
  for (const f of facts) {
    const src = readFile(f.file);
    if (src === null) { broken.push({ fact: f, reason: `file not found: ${f.file}` }); continue; }
    let pattern = f.re;
    let flags = 'm';
    const inline = /^\(\?i\)/.exec(pattern);
    if (inline) { pattern = pattern.slice(4); flags = 'mi'; }
    const m = new RegExp(pattern, flags).exec(src);
    if (!m) { broken.push({ fact: f, reason: `pattern not found in ${f.file}: /${f.re}/` }); continue; }
    ok.push({ ...f, line: lineOf(src, m.index) });
  }
  return { ok, broken };
}

const SIGNALS = [
  ['audio', /\baudio\/|\baudioMime\b|\bmimeFromExt\(audio|\bspeech-to-text\b|\btranscri\w+/i],
  ['image', /\bimage\/|\binline_?[dD]ata\b.*image|\bnameplate\b|\breceipt\b|\bphoto\b/i],
  ['customer text', /\bcustomer\b|\bcaller\b|\bhomeowner\b/i],
];

function routeFacts(vendor, routing, registrySrc) {
  if (!vendor.gateway) return null;
  const entries = [...maskComments(registrySrc).matchAll(/\{\s*provider:\s*"(\w+)"\s*,\s*priority:\s*(\d+)\s*,\s*model:\s*"([^"]+)"\s*\}/g)]
    .filter((m) => m[1] === vendor.id).map((m) => ({ priority: Number(m[2]), model: m[3] }));
  const tasks = [...routing.routes.entries()].filter(([, chain]) => Array.isArray(chain) && chain.includes(vendor.id)).map(([t]) => t).sort();
  const total = routing.routes.size;
  return { entries, tasks, total };
}

// ---------------------------------------------------------------------------------------------
// Model computation (reads the repo)
// ---------------------------------------------------------------------------------------------
export function computeModel(root) {
  const read = (rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null);
  const scan = scanRepo(root);
  const registrySrc = read(REGISTRY_TS) ?? '';
  const cards = [];
  const errors = [];

  for (const v of CARD_VENDORS) {
    const sites = scan.sites.filter((s) => s.kind !== 'gateway' && v.inventoryId && s.provider === v.inventoryId);
    const adapterSites = sites.filter((s) => s.kind === 'provider-adapter');
    const callSites = sites.filter((s) => s.kind !== 'provider-adapter');
    const files = uniq([...(v.adapter ? [v.adapter] : []), ...(v.files ?? []), ...sites.map((s) => s.file)]).filter((f) => read(f) !== null);

    const models = []; const envs = []; const hosts = []; const timeouts = []; const regionHits = []; const modality = new Map();
    let transcriberLiterals = 0;
    for (const f of files) {
      const src = read(f);
      const c = extractConfig(src, v);
      c.models.forEach((m) => models.push({ ...m, file: f }));
      envs.push(...c.envs); hosts.push(...c.hosts);
      if (f === v.adapter) timeouts.push(...c.timeouts);
      const code = maskComments(src);
      for (const m of code.matchAll(/\b(region|data[_-]?residency)\b/gi)) regionHits.push(`${f}:${lineOf(code, m.index)}`);
      if (v.transcriberScan) transcriberLiterals += [...code.matchAll(/\btranscriber\s*:\s*\{/g)].length;
      for (const [label, re] of SIGNALS) if (re.test(code)) { modality.set(label, [...(modality.get(label) ?? []), f]); }
    }

    const { ok, broken } = verifyFacts(v.facts, read);
    broken.forEach((b) => errors.push(`${v.id}: ${b.reason} — "${b.fact.text}"`));
    const evals = (v.evals ?? []).filter((p) => read(p) !== null);
    (v.evals ?? []).filter((p) => read(p) === null).forEach((p) => errors.push(`${v.id}: eval path does not exist: ${p}`));
    if (v.exit && read(v.exit) === null) errors.push(`${v.id}: vendor-exit page does not exist: ${v.exit}`);

    let blindSpot = null;
    if (v.blindSpotProvider) {
      const p = PROVIDERS.find((x) => x.id === v.blindSpotProvider);
      const seen = files.some((f) => p && p.re.test(maskComments(read(f))));
      blindSpot = { provider: v.blindSpotProvider, detectedByInventory: seen };
    }

    cards.push({
      vendor: v, files, adapterFile: v.adapter && read(v.adapter) !== null ? v.adapter : null,
      callSites: callSites.map((s) => ({ file: s.file, line: s.line })),
      adapterSites: adapterSites.length,
      models, envs: uniq(envs).sort(), hosts: uniq(hosts).sort(), timeouts: uniq(timeouts).sort((a, b) => a - b),
      regionHits: uniq(regionHits).slice(0, 3), regionHitTotal: uniq(regionHits).length,
      route: routeFacts(v, scan.routing, registrySrc),
      facts: ok, evals, transcriberLiterals, blindSpot,
      modality: [...modality.entries()].map(([k, fs]) => ({ label: k, files: uniq(fs).length })),
    });
  }

  // Coverage: every provider the inventory detects must have a card.
  const covered = new Set(CARD_VENDORS.map((v) => v.inventoryId).filter(Boolean));
  const detected = uniq(scan.sites.filter((s) => s.provider).map((s) => s.provider));
  for (const id of detected) if (!covered.has(id)) errors.push(`provider "${id}" is detected by inventory.mjs but has no model card (add it to CARD_VENDORS)`);

  return { cards, errors, fileCount: scan.fileCount, taskCount: scan.routing.routes.size };
}

// ---------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------
const FACT_ORDER = ['purpose', 'config', 'data', 'failure'];
const factsOf = (c, section) => c.facts.filter((f) => f.section === section);
const bullet = (f) => `- ${f.text} \`${f.file}:${f.line}\``;

export function renderGenerated(c) {
  const v = c.vendor;
  const L = [];
  L.push(BEGIN);
  L.push('_Generated by `node scripts/ai-governance/gen-model-cards.mjs` — do not edit between the markers. Static scan of this checkout: it shows what the source references, not what is configured or contracted in production._');
  L.push('');
  L.push('### 1. Purpose and where it is used');
  if (v.note) L.push(`${v.note}`, '');
  const purpose = factsOf(c, 'purpose');
  if (purpose.length) L.push(...purpose.map(bullet), '');
  if (c.route) {
    const r = c.route;
    L.push(`- Gateway routing: ${r.entries.length ? r.entries.map((e) => `priority ${e.priority}, model \`${e.model}\``).join('; ') : 'not an entry of any static chain'}. Appears in ${r.tasks.length} of ${r.total} routed tasks${r.tasks.length ? `: ${r.tasks.map((t) => `\`${t}\``).join(', ')}` : ''}.`);
  }
  if (c.adapterFile) L.push(`- Gateway adapter: \`${c.adapterFile}\`.`);
  if (c.callSites.length) {
    L.push(`- Call sites detected by the inventory scan (outside the gateway adapter): ${c.callSites.length} in ${uniq(c.callSites.map((s) => s.file)).length} files:`);
    const byFile = uniq(c.callSites.map((s) => s.file)).sort();
    L.push('  ' + byFile.map((f) => `\`${fn(f)}\``).join(', ') + '.');
  } else if (!c.route && v.id !== 'openai') {
    L.push('- No call sites detected by the inventory scan.');
  }
  L.push('');

  L.push('### 2. Models and configuration');
  const grouped = new Map();
  for (const m of c.models) { const k = `${m.name} = \`${m.value}\``; grouped.set(k, uniq([...(grouped.get(k) ?? []), m.file])); }
  const models = [...grouped.entries()].map(([k, files]) => `${k} in ${files.length === 1 ? `\`${files[0]}\`` : `${plural(files.length, 'file')} (e.g. ${files.slice(0, 2).map((f) => `\`${fn(f)}\``).join(', ')})`}`);
  L.push(models.length ? models.map((m) => `- ${m}`).join('\n') : '- No default model constant found by the scan. Models for this vendor are chosen outside this repository: TODO(owner) record them.');
  L.push(`- Environment variable names read: ${c.envs.length ? c.envs.map((e) => `\`${e}\``).join(', ') : 'none found'} (names only).`);
  L.push(`- Hosts referenced: ${c.hosts.length ? c.hosts.map((h) => `\`${h}\``).join(', ') : 'none'}.`);
  if (c.timeouts.length) L.push(`- Request timeouts in the adapter (ms): ${c.timeouts.join(', ')}.`);
  L.push(...factsOf(c, 'config').map(bullet));
  if (v.manualNote) L.push(`- ${v.manualNote}`);
  if (c.transcriberLiterals === 0 && v.transcriberScan) L.push('- No `transcriber: {` object literal was found in Vapi-related code, so the STT provider and model are not determinable from this repository: TODO(owner).');
  if (c.blindSpot) L.push(`- Inventory blind spot: \`inventory.mjs\` ${c.blindSpot.detectedByInventory ? 'detects' : 'does NOT detect'} \`${c.blindSpot.provider}\` in these files.`);
  L.push('');

  L.push('### 3. Data sent (from code)');
  const data = factsOf(c, 'data');
  L.push(data.length ? data.map(bullet).join('\n') : '- No data-flow statement could be anchored in code: TODO(owner).');
  if (c.modality.length) L.push(`- Keyword signals in related files (hints only, not facts): ${c.modality.map((m) => `${m.label} (${plural(m.files, 'file')})`).join(', ')}.`);
  L.push('- Which customer fields end up in each prompt depends on the individual call site; review the files listed in section 1.');
  L.push('');

  L.push('### 4. Failure behaviour (from code)');
  const failure = factsOf(c, 'failure');
  L.push(failure.length ? failure.map(bullet).join('\n') : '- No failure-handling statement could be anchored in code: TODO(owner).');
  if (v.id === 'vapi' || v.id === 'elevenlabs') L.push('- Runbooks: `docs/runbooks/voice-provider-outage.md`, `docs/runbooks/voice-resilience.md`, `docs/security/voice-incident-response.md`.');
  if (c.regionHitTotal) L.push(`- Region keyword scan ("region" / "data residency") hit ${c.regionHitTotal} line(s) in related files, for example ${c.regionHits.map((h) => `\`${h}\``).join(', ')}. A keyword scan proves nothing either way; confirm region in section 5.`);
  else L.push('- Region keyword scan ("region" / "data residency") found no match in related files. This does not show where the vendor processes data; confirm in section 5.');
  L.push('');

  L.push('### Evaluation assets in this repository');
  L.push(c.evals.length ? c.evals.map((e) => `- \`${e}\``).join('\n') : '- None specific to this vendor were found.');
  L.push('- These are test and eval ASSETS. No result is recorded here; record dated results in section 7.');
  L.push(END);
  return L.join('\n');
}

export function renderSkeleton(c) {
  const v = c.vendor;
  const rows = [
    ['Vendor / product', v.name],
    ['Kind', v.kind],
    ['Card owner', 'TODO(owner)'],
    ['Approved by / date', 'TODO(owner)'],
    ['Last reviewed (YYYY-MM-DD)', 'TODO(owner)'],
    ['Risk class', 'TODO(counsel)'],
    ['Vendor exit plan', v.exit ? `[\`${v.exit}\`](../../../${v.exit})` : 'n/a (no Vireek-side vendor integration) — TODO(owner) confirm'],
  ];
  return [
    `# Model card — ${v.name}`,
    '',
    '> **DRAFT — not approved.** Sections 1–4 come from this repository\'s source only (static scan). Everything else is a fill-in: **TODO(owner)** = a fact only the business can supply, **TODO(counsel)** = a legal or contractual judgement. No compliance claim is made. Template: [`../model-card-template.md`](../model-card-template.md) · Governance: [`../model-governance.md`](../model-governance.md).',
    '',
    '| Field | Value |', '|---|---|',
    ...rows.map(([a, b]) => `| ${a} | ${cell(b)} |`),
    '',
    renderGenerated(c),
    '',
    '## 5. Region and residency (human-confirmed)',
    '',
    '| Item | Value |', '|---|---|',
    '| Processing region(s) contractually committed | TODO(owner) |',
    '| Region setting actually configured at the vendor | TODO(owner) |',
    '| Cross-border transfer mechanism | TODO(counsel) |',
    ...(v.id === 'vapi' ? ['| STT provider / model / region inside Vapi | TODO(owner) |', '| Live-assistant LLM provider / model inside Vapi | TODO(owner) |', '| TTS provider / voice / region inside Vapi | TODO(owner) |'] : []),
    '',
    '## 6. Vendor terms (retention, training, sub-processing)',
    '',
    '| Item | Value |', '|---|---|',
    '| Prompt / audio retention at vendor | TODO(counsel) |',
    '| Vendor trains on Vireek or customer data? | TODO(counsel) |',
    '| Zero-retention / opt-out configured | TODO(owner) |',
    '| DPA / sub-processor listing | TODO(counsel) |',
    '',
    '## 7. Evaluation results',
    '',
    '| Date | Suite / asset | Result | Evidence | Run by |', '|---|---|---|---|---|',
    '| — | — | no result recorded | — | TODO(owner) |',
    '',
    '## 8. Known issues and incidents',
    '',
    '| Date | Description | Register / incident link | Status |', '|---|---|---|---|',
    '| — | none recorded | — | — |',
    '',
    '## 9. Change log',
    '',
    '| Date | Change | By |', '|---|---|---|',
    '| — | card created by generator | — |',
    '',
  ].join('\n');
}

export function mergeCard(existing, c) {
  const block = renderGenerated(c);
  if (existing === null) return renderSkeleton(c);
  const a = existing.indexOf(BEGIN);
  const b = existing.indexOf(END);
  if (a === -1 || b === -1 || b < a) return null; // markers damaged: caller reports instead of guessing
  return existing.slice(0, a) + block + existing.slice(b + END.length);
}

export function renderIndex(model) {
  const L = [
    '# Model cards',
    '',
    '> Generated index. One card per LLM / embedding / STT / TTS / voice-platform vendor found in code, plus the browser speech API. Cards are DRAFT until the owner approves them. Governance: [`../model-governance.md`](../model-governance.md) · Template: [`../model-card-template.md`](../model-card-template.md).',
    '',
    `<!-- BEGIN GENERATED:index -->`,
    `_Generated by \`node scripts/ai-governance/gen-model-cards.mjs\`. Source files scanned: ${model.fileCount}; gateway tasks routed: ${model.taskCount}._`,
    '',
    '| Vendor | Kind | Gateway tasks | Direct call sites | Anchored facts | Card |', '|---|---|---|---|---|---|',
    ...model.cards.map((c) => `| ${cell(c.vendor.name)} | ${cell(c.vendor.kind)} | ${c.route ? c.route.tasks.length : '—'} | ${c.callSites.length} | ${c.facts.length} | [\`${c.vendor.slug}.md\`](./${c.vendor.slug}.md) |`),
    `<!-- END GENERATED:index -->`,
    '',
    '## Not covered by a card (read before relying on this set)',
    '',
    '- Vendor-side settings inside Vapi (STT, live-assistant LLM, TTS) are invisible to code; they are fill-in rows in the Vapi card.',
    '- A model provider named only inside a Vapi payload (for example `openai`) is invisible to `inventory.mjs`; it has its own card and the blind spot is stated there.',
    '- AI features switched on inside third-party products with no code here are not detectable: TODO(owner) list them by hand.',
    '',
  ];
  return L.join('\n');
}

export function mergeIndex(existing, model) {
  const fresh = renderIndex(model);
  if (existing === null) return fresh;
  const a = existing.indexOf('<!-- BEGIN GENERATED:index -->');
  const b = existing.indexOf('<!-- END GENERATED:index -->');
  if (a === -1 || b === -1 || b < a) return null;
  const f1 = fresh.indexOf('<!-- BEGIN GENERATED:index -->');
  const f2 = fresh.indexOf('<!-- END GENERATED:index -->');
  return existing.slice(0, a) + fresh.slice(f1, f2) + existing.slice(b);
}

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------
export function run(argv, root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), out = console) {
  const check = argv.includes('--check');
  const json = argv.includes('--json');
  const model = computeModel(root);
  if (json) { out.log(JSON.stringify({ errors: model.errors, cards: model.cards.map((c) => ({ id: c.vendor.id, facts: c.facts.length, callSites: c.callSites.length })) }, null, 2)); return model.errors.length ? 1 : 0; }

  const problems = [...model.errors];
  const writes = [];
  for (const c of model.cards) {
    const rel = `${CARDS_DIR}/${c.vendor.slug}.md`;
    const abs = join(root, rel);
    const existing = existsSync(abs) ? readFileSync(abs, 'utf8') : null;
    const next = mergeCard(existing, c);
    if (next === null) { problems.push(`${rel}: GENERATED markers are missing or damaged; restore them or delete the file to regenerate`); continue; }
    if (existing !== null) for (const h of REQUIRED_HEADINGS) if (!existing.includes(h)) problems.push(`${rel}: required heading missing: ${h}`);
    if (existing === null && check) problems.push(`${rel}: missing (run without --check)`);
    else if (existing !== null && existing !== next && check) problems.push(`${rel}: generated block is stale (run without --check)`);
    if (existing !== next) writes.push([rel, abs, next]);
  }
  const idxAbs = join(root, INDEX_PATH);
  const idxExisting = existsSync(idxAbs) ? readFileSync(idxAbs, 'utf8') : null;
  const idxNext = mergeIndex(idxExisting, model);
  if (idxNext === null) problems.push(`${INDEX_PATH}: GENERATED:index markers are missing or damaged`);
  else if (idxExisting !== idxNext) { if (check) problems.push(`${INDEX_PATH}: stale (run without --check)`); writes.push([INDEX_PATH, idxAbs, idxNext]); }

  if (check || problems.length) {
    if (problems.length) { out.error(`model cards: ${problems.length} problem(s)\n` + problems.map((p) => `  - ${p}`).join('\n')); return 1; }
    out.log(`model cards: OK (${model.cards.length} cards, ${model.cards.reduce((n, c) => n + c.facts.length, 0)} anchored facts verified)`);
    return 0;
  }
  for (const [rel, abs, text] of writes) { mkdirSync(dirname(abs), { recursive: true }); writeFileSync(abs, text); out.log(`wrote ${rel}`); }
  out.log(`model cards: ${model.cards.length} cards, ${writes.length} file(s) changed`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exit(run(process.argv.slice(2)));
}
