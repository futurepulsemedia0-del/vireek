// supabase/functions/_shared/demo/demoGate.ts
//
// Admission control shared by the public demo endpoints (demo-chat, demo-voice-gate). Pure: the limiter and the
// kill switch are injected, so Vitest runs it with in-memory fakes.
//
// Order matters:
//   1. kill switch `public_demo` (fails closed: unknown state = stopped)
//   2. per-client burst limit
//   3. per-client hourly limit
//   4. global daily limit (economic safety valve; UTC day)
// A client that is already over its own limit never reaches the global counter, so one abuser cannot drain the
// shared budget with requests that are rejected anyway. Every step fails CLOSED: these endpoints spend money.

import { rateLimitBucket } from "../http/publicGuard.ts";
import type { RateLimiter } from "../http/rateLimit.ts";
import type { DemoErrorCode } from "./demoPolicy.ts";

export type DemoSurface = "chat" | "voice";

export interface DemoGateLimits {
  perMinute: number;
  perHour: number;
  globalPerDay: number;
}

export interface DemoGateDeps {
  limiter: RateLimiter;
  /** true when the `public_demo` kill switch is engaged (or its state is unknown). */
  isStopped: () => Promise<boolean>;
  /** Secret salt for the client-IP hash. Must not be a value that ships to browsers. */
  salt: string;
}

export type DemoGateResult =
  | { allowed: true; remainingThisHour: number }
  | { allowed: false; code: DemoErrorCode; retryAfter: number };

const DAY_SECONDS = 86_400;

export async function checkDemoGate(
  req: Request,
  deps: DemoGateDeps,
  surface: DemoSurface,
  limits: DemoGateLimits,
): Promise<DemoGateResult> {
  try {
    if (await deps.isStopped()) return { allowed: false, code: "stopped", retryAfter: 60 };

    const minuteBucket = await rateLimitBucket(req, { endpoint: `demo-${surface}-m`, salt: deps.salt });
    const minute = await deps.limiter.hit(minuteBucket, limits.perMinute, 60);
    if (!minute.allowed) return { allowed: false, code: "rate_limited", retryAfter: minute.retryAfter };

    const hourBucket = await rateLimitBucket(req, { endpoint: `demo-${surface}-h`, salt: deps.salt });
    const hour = await deps.limiter.hit(hourBucket, limits.perHour, 3600);
    if (!hour.allowed) return { allowed: false, code: "rate_limited", retryAfter: hour.retryAfter };

    const day = await deps.limiter.hit(`pub:demo-${surface}:global`, limits.globalPerDay, DAY_SECONDS);
    if (!day.allowed) return { allowed: false, code: "daily_cap", retryAfter: day.retryAfter };

    return { allowed: true, remainingThisHour: hour.remaining };
  } catch {
    return { allowed: false, code: "unavailable", retryAfter: 30 };
  }
}
