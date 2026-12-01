// src/lib/sidecar/adapter.ts
//
// Vendor-neutral read-only adapter contract for external field-service systems, plus the transport-level
// machinery every adapter needs: retry with exponential backoff + full jitter (honouring Retry-After), a token
// bucket rate limiter, and a checkpointed cursor pull loop that can resume after a crash without re-reading or
// skipping pages. Everything is injectable (sleep, clock, random) so it is deterministic under test.
//
// HONESTY: no vendor adapter in this file talks to a real API. ServiceTitan / Jobber / Housecall Pro adapters
// run against RECORDED FIXTURES ONLY and are labelled `not_live_verified`. [VERIFY] API availability, OAuth
// scopes, pagination model, rate limits and partner/data-processing terms with each vendor before any live use.
// [COUNSEL] data-processing terms with third-party systems.

export type VendorSystem = 'servicetitan' | 'jobber' | 'housecall_pro';
export type Entity = 'invoices' | 'payments' | 'customers';

export interface Page<T> {
  items: T[];
  /** null = last page. Opaque to callers; persisted verbatim as the resume point. */
  nextCursor: string | null;
}

import type { ExternalCustomerDto, ExternalInvoiceDto, ExternalPaymentDto } from '../../../supabase/functions/_shared/sidecar/types';
export type { EntityDto, ExternalCustomerDto, ExternalInvoiceDto, ExternalPaymentDto } from '../../../supabase/functions/_shared/sidecar/types';

export type HealthCode = 'ok' | 'auth_failed' | 'rate_limited' | 'unavailable' | 'scope_missing';
export interface HealthStatus {
  ok: boolean;
  code: HealthCode;
  latencyMs: number;
}
export type AuthResult = { ok: true } | { ok: false; code: 'auth_failed' | 'scope_missing' | 'unavailable' };

export interface ExternalSourceAdapter {
  readonly system: VendorSystem | 'quickbooks';
  readonly verification: 'not_live_verified' | 'live_verified';
  authenticate(): Promise<AuthResult>;
  listInvoices(since: string | null, cursor: string | null): Promise<Page<ExternalInvoiceDto>>;
  listPayments(since: string | null, cursor: string | null): Promise<Page<ExternalPaymentDto>>;
  listCustomers(since: string | null, cursor: string | null): Promise<Page<ExternalCustomerDto>>;
  healthCheck(): Promise<HealthStatus>;
}

// ----------------------------------------------------------------------------- errors

export type AdapterErrorCode = 'auth_failed' | 'rate_limited' | 'unavailable' | 'bad_response' | 'cancelled' | 'retries_exhausted';
export class AdapterError extends Error {
  readonly code: AdapterErrorCode;
  readonly retryAfterMs: number | null;
  constructor(code: AdapterErrorCode, retryAfterMs: number | null = null) {
    super(code); // message is a code only: never put URLs, tokens or response bodies in errors that may be logged
    this.name = 'AdapterError';
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

// ----------------------------------------------------------------------------- transport + retry

export interface HttpRequest {
  method: 'GET' | 'POST';
  url: string;
  headers: Record<string, string>;
  body?: string;
}
export interface HttpResponse {
  status: number;
  headers: Record<string, string>; // lower-cased names
  json: unknown;
}
export type Transport = (req: HttpRequest) => Promise<HttpResponse>;

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}
export const DEFAULT_RETRY: RetryPolicy = { maxAttempts: 5, baseDelayMs: 500, maxDelayMs: 30_000 };

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
  random(): number; // [0,1)
}
export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  random: () => Math.random(),
};

/** Retry-After as seconds ("120") or an HTTP date. Returns ms >= 0, or null when absent/unparseable. */
export function parseRetryAfter(value: string | undefined, nowMs: number): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Math.min(Number(v) * 1000, 24 * 3600_000);
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.max(0, Math.min(at - nowMs, 24 * 3600_000));
}

/** Full-jitter exponential backoff: random in [0, min(max, base * 2^(attempt-1))]. */
export function backoffDelay(attempt: number, p: RetryPolicy, random: number): number {
  const cap = Math.min(p.maxDelayMs, p.baseDelayMs * 2 ** (attempt - 1));
  return Math.floor(random * cap);
}

/** Sends a request, retrying 408/429/5xx and network failures. 401/403 -> auth_failed (never retried). */
export async function requestWithRetry(send: Transport, req: HttpRequest, clock: Clock = systemClock, policy: RetryPolicy = DEFAULT_RETRY): Promise<HttpResponse> {
  let last: AdapterError = new AdapterError('unavailable');
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt++) {
    let res: HttpResponse | null = null;
    try {
      res = await send(req);
    } catch {
      last = new AdapterError('unavailable'); // network error
    }
    if (res) {
      if (res.status >= 200 && res.status < 300) return res;
      if (res.status === 401 || res.status === 403) throw new AdapterError('auth_failed');
      if (res.status === 429) last = new AdapterError('rate_limited', parseRetryAfter(res.headers['retry-after'], clock.now()));
      else if (res.status === 408 || res.status >= 500) last = new AdapterError('unavailable', parseRetryAfter(res.headers['retry-after'], clock.now()));
      else throw new AdapterError('bad_response'); // other 4xx: retrying cannot help
    }
    if (attempt === policy.maxAttempts) break;
    const wait = Math.max(last.retryAfterMs ?? 0, backoffDelay(attempt, policy, clock.random()));
    await clock.sleep(wait);
  }
  throw new AdapterError('retries_exhausted', last.retryAfterMs);
}

/** Token bucket: `ratePerSec` sustained, `burst` immediate. acquire() waits (via clock.sleep) when empty. */
export class RateLimiter {
  private tokens: number;
  private last: number;
  private readonly rate: number;
  private readonly burst: number;
  private readonly clock: Clock;
  constructor(ratePerSec: number, burst: number, clock: Clock = systemClock) {
    this.rate = ratePerSec;
    this.burst = burst;
    this.clock = clock;
    this.tokens = burst;
    this.last = clock.now();
  }
  async acquire(): Promise<void> {
    for (;;) {
      const now = this.clock.now();
      this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.rate);
      this.last = now;
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await this.clock.sleep(Math.ceil(((1 - this.tokens) / this.rate) * 1000));
    }
  }
}

// ----------------------------------------------------------------------------- checkpointed pull

export interface PullState {
  cursor: string | null;
  pages: number;
  items: number;
  done: boolean;
}
export interface PullOptions<T> {
  fetchPage: (cursor: string | null) => Promise<Page<T>>;
  /** Persist the page (idempotently). Only after it resolves is the checkpoint advanced. */
  onPage: (items: T[]) => Promise<void>;
  /** Persist the resume point. Called after every successfully processed page. */
  saveCheckpoint: (state: PullState) => Promise<void>;
  resumeFrom?: string | null;
  maxPages?: number;
  signal?: { cancelled: boolean };
}

/**
 * Crash-safe pagination: a page is processed (onPage) BEFORE its nextCursor is checkpointed, so a crash re-reads
 * at most the one in-flight page. onPage must therefore be idempotent (it is: upserts keyed by source_id).
 */
export async function pullAll<T>(o: PullOptions<T>): Promise<PullState> {
  const maxPages = o.maxPages ?? 10_000;
  const seen = new Set<string>();
  const state: PullState = { cursor: o.resumeFrom ?? null, pages: 0, items: 0, done: false };
  while (state.pages < maxPages) {
    if (o.signal?.cancelled) throw new AdapterError('cancelled');
    const cursorUsed = state.cursor;
    const page = await o.fetchPage(cursorUsed);
    await o.onPage(page.items);
    state.pages++;
    state.items += page.items.length;
    state.cursor = page.nextCursor;
    state.done = page.nextCursor === null;
    await o.saveCheckpoint({ ...state });
    if (state.done) return state;
    if (page.nextCursor === cursorUsed || seen.has(page.nextCursor as string)) throw new AdapterError('bad_response'); // cursor loop
    seen.add(page.nextCursor as string);
  }
  return state; // hit maxPages; caller resumes from state.cursor
}

// ----------------------------------------------------------------------------- recorded-fixture adapters

export interface AdapterFixtures {
  invoices: ExternalInvoiceDto[];
  payments: ExternalPaymentDto[];
  customers: ExternalCustomerDto[];
  /** items per page (default 2) */
  pageSize?: number;
  /** simulate failures for tests: number of leading calls that fail with this HTTP status */
  failFirst?: { status: number; times: number };
  health?: HealthCode;
}

export const VENDOR_VERIFY_NOTES: Record<VendorSystem, readonly string[]> = {
  servicetitan: ['[VERIFY] API availability and partner/app approval', '[VERIFY] OAuth flow and scopes for invoices, payments, customers', '[VERIFY] pagination model, rate limits, field names', '[COUNSEL] data-processing terms'],
  jobber: ['[VERIFY] API availability and app approval', '[VERIFY] GraphQL scopes, cost-based throttling, field names', '[COUNSEL] data-processing terms'],
  housecall_pro: ['[VERIFY] public API availability and plan requirements', '[VERIFY] auth method, scopes, pagination, rate limits', '[COUNSEL] data-processing terms'],
};

function sinceFilter<T extends { modifiedAt: string | null }>(items: readonly T[], since: string | null): T[] {
  return since === null ? [...items] : items.filter((i) => i.modifiedAt === null || i.modifiedAt >= since);
}

/** Fixture-backed adapter: opaque numeric-offset cursors, `since` filtering, scripted failures. Never networks. */
export class FixtureAdapter implements ExternalSourceAdapter {
  readonly system: VendorSystem;
  readonly verification = 'not_live_verified' as const;
  readonly calls: { entity: Entity; since: string | null; cursor: string | null }[] = [];
  private readonly fx: AdapterFixtures;
  private failures: number;
  constructor(system: VendorSystem, fixtures: AdapterFixtures) {
    this.system = system;
    this.fx = fixtures;
    this.failures = fixtures.failFirst?.times ?? 0;
  }
  async authenticate(): Promise<AuthResult> {
    return this.fx.health === 'auth_failed' ? { ok: false, code: 'auth_failed' } : this.fx.health === 'scope_missing' ? { ok: false, code: 'scope_missing' } : { ok: true };
  }
  async healthCheck(): Promise<HealthStatus> {
    const code = this.fx.health ?? 'ok';
    return { ok: code === 'ok', code, latencyMs: 0 };
  }
  listInvoices(since: string | null, cursor: string | null) { return this.page('invoices', this.fx.invoices, since, cursor); }
  listPayments(since: string | null, cursor: string | null) { return this.page('payments', this.fx.payments, since, cursor); }
  listCustomers(since: string | null, cursor: string | null) { return this.page('customers', this.fx.customers, since, cursor); }

  private async page<T extends { modifiedAt: string | null }>(entity: Entity, all: readonly T[], since: string | null, cursor: string | null): Promise<Page<T>> {
    this.calls.push({ entity, since, cursor });
    if (this.failures > 0 && this.fx.failFirst) {
      this.failures--;
      throw new AdapterError(this.fx.failFirst.status === 429 ? 'rate_limited' : 'unavailable');
    }
    const size = this.fx.pageSize ?? 2;
    const start = cursor === null ? 0 : Number(cursor);
    if (!Number.isInteger(start) || start < 0) throw new AdapterError('bad_response');
    const rows = sinceFilter(all, since);
    const items = rows.slice(start, start + size);
    return { items, nextCursor: start + size < rows.length ? String(start + size) : null };
  }
}

export const createServiceTitanFixtureAdapter = (f: AdapterFixtures) => new FixtureAdapter('servicetitan', f);
export const createJobberFixtureAdapter = (f: AdapterFixtures) => new FixtureAdapter('jobber', f);
export const createHousecallProFixtureAdapter = (f: AdapterFixtures) => new FixtureAdapter('housecall_pro', f);
