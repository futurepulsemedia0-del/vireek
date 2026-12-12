// supabase/functions/demo-chat/handler.ts
//
// Request handler for the public "Talk to Sarah" typed demo. All side-effecting collaborators (admission gate,
// AI Core, logging) are injected by index.ts, so Vitest drives this file with fakes.
//
// Wire format of the streamed reply (unchanged): one JSON object per SSE "data:" line
//   {"delta": "..."} | {"done": true, "provider": "...", "model": "..."} | {"error": "...", "code": "..."}
// Validation, admission and rate-limit failures are plain JSON (see demoPolicy.ts) with a real HTTP status.

import {
  DEMO_EMPTY_REPLY,
  DEMO_MAX_BODY_BYTES,
  demoErrorResponse,
  parseDemoChatBody,
  readBodyCapped,
  type DemoErrorCode,
  type DemoTurn,
} from "../_shared/demo/demoPolicy.ts";
import type { DemoGateResult } from "../_shared/demo/demoGate.ts";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const SSE_HEADERS: Record<string, string> = {
  ...CORS_HEADERS,
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

export const DEMO_CHAT_DEADLINE_MS = 30_000;
const MAX_TOKENS = 220;

export interface DemoAskResult {
  meta: { provider: string; model: string; latencyMs: number; wasFallback: boolean; attempts: unknown[] };
}

export interface DemoChatDeps {
  gate: (req: Request) => Promise<DemoGateResult>;
  ask: (
    opts: { task: "demo_chat"; messages: DemoTurn[]; maxTokens: number; source: string },
    onDelta: (delta: string) => void,
  ) => Promise<DemoAskResult>;
  /** Maps an AI Core error to a safe user-facing code (never leaks provider details). */
  classifyError: (err: unknown) => DemoErrorCode;
  /** One structured line per request. Must never receive message text or IPs. */
  log: (entry: Record<string, unknown>) => void;
  deadlineMs?: number;
}

function sse(payload: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

export async function handleDemoChat(req: Request, deps: DemoChatDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: CORS_HEADERS });
  if (req.method !== "POST") return demoErrorResponse("method_not_allowed", CORS_HEADERS);

  try {
    const text = await readBodyCapped(req, DEMO_MAX_BODY_BYTES);
    if (text === null) return demoErrorResponse("payload_too_large", CORS_HEADERS);
    let raw: unknown = null;
    try {
      raw = JSON.parse(text);
    } catch {
      return demoErrorResponse("bad_request", CORS_HEADERS);
    }
    const parsed = parseDemoChatBody(raw);
    if (!parsed.ok) return demoErrorResponse(parsed.code, CORS_HEADERS);

    const gate = await deps.gate(req);
    if (!gate.allowed) {
      deps.log({ event: "demo_chat_rejected", code: gate.code });
      return demoErrorResponse(gate.code, CORS_HEADERS, gate.retryAfter);
    }

    const messages: DemoTurn[] = [...parsed.history, { role: "user", content: parsed.message }];
    const deadlineMs = deps.deadlineMs ?? DEMO_CHAT_DEADLINE_MS;
    let closed = false;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let received = false;
        const send = (payload: Record<string, unknown>) => {
          if (closed) return;
          try {
            controller.enqueue(sse(payload));
          } catch {
            closed = true; // client went away
          }
        };
        const finish = () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch { /* already closed */ }
        };

        let timer: ReturnType<typeof setTimeout> | undefined;
        const deadline = new Promise<"timeout">((resolve) => {
          timer = setTimeout(() => resolve("timeout"), deadlineMs);
        });
        const startedAt = Date.now();
        try {
          const run = deps.ask(
            { task: "demo_chat", messages, maxTokens: MAX_TOKENS, source: "demo-chat" },
            (delta) => {
              if (!delta) return;
              received = true;
              send({ delta });
            },
          );
          const outcome = await Promise.race([run, deadline]);
          if (outcome === "timeout") {
            run.catch(() => {}); // late failure of the abandoned run must not become an unhandled rejection
            deps.log({ event: "demo_chat_timeout", partial: received });
            if (received) send({ done: true });
            else send({ error: "That took too long. Please try again.", code: "timeout" });
          } else {
            if (!received) send({ delta: DEMO_EMPTY_REPLY[parsed.locale] });
            deps.log({
              event: "demo_chat_ok",
              provider: outcome.meta.provider,
              model: outcome.meta.model,
              latencyMs: outcome.meta.latencyMs,
              fallback: outcome.meta.wasFallback,
              attempts: outcome.meta.attempts.length,
              totalMs: Date.now() - startedAt,
            });
            send({ done: true, provider: outcome.meta.provider, model: outcome.meta.model });
          }
        } catch (err) {
          const code = deps.classifyError(err);
          deps.log({ event: "demo_chat_failed", code, partial: received });
          send({ error: "I'm having trouble responding right now — please try again in a moment.", code });
        } finally {
          if (timer) clearTimeout(timer);
          finish();
        }
      },
      cancel() {
        closed = true;
      },
    });

    return new Response(stream, { headers: SSE_HEADERS });
  } catch (err) {
    deps.log({ event: "demo_chat_internal", message: err instanceof Error ? err.message.slice(0, 200) : "unknown" });
    return demoErrorResponse("internal", CORS_HEADERS);
  }
}
