// Key protection: provider interface for KMS/HSM-backed key wrapping, plus a LOCAL TEST DOUBLE
// for the wrapper and for the key-escrow recovery procedure.
//
// STATUS: interface + test doubles only. Nothing here talks to an HSM or to a production KMS, and
// nothing in production code imports the doubles. See docs/security/key-management.md.
//
// ISOMORPHIC (browser, Deno, Node >= 20). WebCrypto only.

import { bs, fromBase64, toBase64, wipe } from './envelope.ts';
import { KmsError, type DataKey, type EncryptionContext, type KmsProvider } from './kms.ts';

export type KeyState = 'enabled' | 'disabled' | 'pending_deletion';

/**
 * A KmsProvider that can also report key state and re-wrap a data key under another key
 * WITHOUT the plaintext leaving the provider (AWS KMS ReEncrypt, HSM re-wrap, ...).
 */
export interface KeyProtectionProvider extends KmsProvider {
  keyState(keyRef: string): Promise<KeyState>;
  rewrap(fromKeyRef: string, toKeyRef: string, wrapped: string, ctx: EncryptionContext): Promise<string>;
}

// ---------------------------------------------------------------------------
// Local test double: wrapper
// ---------------------------------------------------------------------------

const enc = new TextEncoder();
const PREFIX = 'lt1';

/** Canonical, order-independent encoding of the context + key reference, used as GCM AAD. */
function aadFor(keyRef: string, ctx: EncryptionContext): Uint8Array {
  const pairs = Object.entries(ctx).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return enc.encode(`vireek:local-test-kms:v1|${keyRef}|${JSON.stringify(pairs)}`);
}

export interface LocalTestKeyProviderOptions {
  /** Must be the literal `true`. Forces callers to acknowledge this is not a real KMS. */
  acknowledgeTestOnly: true;
}

export class LocalTestKeyProvider implements KeyProtectionProvider {
  private readonly keys = new Map<string, { kek: CryptoKey; state: KeyState }>();

  constructor(opts: LocalTestKeyProviderOptions) {
    if (opts?.acknowledgeTestOnly !== true) throw new Error('LocalTestKeyProvider is a test double');
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    if (env?.NODE_ENV === 'production') throw new Error('LocalTestKeyProvider must not run in production');
  }

  async createKey(keyRef: string): Promise<void> {
    if (!keyRef || this.keys.has(keyRef)) throw new KmsError('INVALID_REQUEST', 'Key already exists or ref empty');
    const kek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    this.keys.set(keyRef, { kek, state: 'enabled' });
  }

  setState(keyRef: string, state: KeyState): void {
    const k = this.keys.get(keyRef);
    if (!k) throw new KmsError('KEY_NOT_FOUND', 'Key not found');
    k.state = state;
  }

  async keyState(keyRef: string): Promise<KeyState> {
    const k = this.keys.get(keyRef);
    if (!k) throw new KmsError('KEY_NOT_FOUND', 'Key not found');
    return k.state;
  }

  private usable(keyRef: string): CryptoKey {
    const k = this.keys.get(keyRef);
    if (!k) throw new KmsError('KEY_NOT_FOUND', 'Key not found');
    if (k.state !== 'enabled') throw new KmsError('KEY_DISABLED', 'Key is not enabled');
    return k.kek;
  }

  async wrap(keyRef: string, dek: Uint8Array, ctx: EncryptionContext): Promise<string> {
    const kek = this.usable(keyRef);
    if (dek.byteLength !== 32) throw new KmsError('INVALID_REQUEST', 'Data key must be 32 bytes');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bs(iv), additionalData: bs(aadFor(keyRef, ctx)) }, kek, bs(dek)),
    );
    return `${PREFIX}.${toBase64(iv)}.${toBase64(ct)}`;
  }

  async unwrap(keyRef: string, wrapped: string, ctx: EncryptionContext): Promise<Uint8Array> {
    const kek = this.usable(keyRef);
    const [p, iv, ct] = wrapped.split('.');
    if (p !== PREFIX || !iv || !ct) throw new KmsError('INVALID_CIPHERTEXT', 'Unrecognised wrapped key');
    try {
      const pt = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bs(fromBase64(iv)), additionalData: bs(aadFor(keyRef, ctx)) }, kek, bs(fromBase64(ct)),
      );
      return new Uint8Array(pt);
    } catch {
      // wrong key, wrong context, or tampering: indistinguishable on purpose
      throw new KmsError('INVALID_CIPHERTEXT', 'Wrapped key failed authentication');
    }
  }

  async generateDataKey(keyRef: string, ctx: EncryptionContext): Promise<DataKey> {
    this.usable(keyRef);
    const plaintext = crypto.getRandomValues(new Uint8Array(32));
    return { plaintext, wrapped: await this.wrap(keyRef, plaintext, ctx) };
  }

  async rewrap(fromKeyRef: string, toKeyRef: string, wrapped: string, ctx: EncryptionContext): Promise<string> {
    this.usable(toKeyRef); // fail before touching the old key
    const dek = await this.unwrap(fromKeyRef, wrapped, ctx);
    try {
      return await this.wrap(toKeyRef, dek, ctx);
    } finally {
      wipe(dek);
    }
  }
}

// ---------------------------------------------------------------------------
// Local test double: escrow recovery procedure (dual control, time-boxed, single use)
// ---------------------------------------------------------------------------

export type EscrowEventType = 'deposited' | 'requested' | 'approved' | 'denied' | 'released' | 'expired';
export interface EscrowEvent { at: string; type: EscrowEventType; keyRef: string; requestId?: string; actor?: string }

export class EscrowError extends Error {
  readonly code: 'NOT_FOUND' | 'SELF_APPROVAL' | 'DUPLICATE_APPROVAL' | 'THRESHOLD_NOT_MET' | 'EXPIRED' | 'ALREADY_RELEASED' | 'INVALID';
  constructor(code: EscrowError['code'], message: string) {
    super(message);
    this.name = 'EscrowError';
    this.code = code;
  }
}

export interface KeyEscrow {
  /** Store key material that is ALREADY sealed under a separate escrow key. Never raw key bytes. */
  deposit(keyRef: string, sealed: string): void;
  requestRecovery(keyRef: string, requestedBy: string, reason: string): string;
  approve(requestId: string, approver: string): void;
  deny(requestId: string, approver: string): void;
  /** Returns the sealed blob once, only after threshold approvals by distinct people other than the requester. */
  release(requestId: string): string;
}

export interface LocalTestEscrowOptions {
  acknowledgeTestOnly: true;
  /** Distinct approvers required (excluding the requester). Must be >= 2. */
  threshold: number;
  /** Request validity window. */
  ttlMs: number;
  now?: () => number;
}

interface Req { keyRef: string; requestedBy: string; reason: string; createdAt: number; approvers: Set<string>; denied: boolean; released: boolean }

export class LocalTestEscrow implements KeyEscrow {
  readonly events: EscrowEvent[] = [];
  private readonly deposits = new Map<string, string>();
  private readonly requests = new Map<string, Req>();
  private readonly now: () => number;
  private seq = 0;

  constructor(private readonly opts: LocalTestEscrowOptions) {
    if (opts?.acknowledgeTestOnly !== true) throw new Error('LocalTestEscrow is a test double');
    if (!Number.isInteger(opts.threshold) || opts.threshold < 2) throw new EscrowError('INVALID', 'threshold must be an integer >= 2');
    if (!(opts.ttlMs > 0)) throw new EscrowError('INVALID', 'ttlMs must be positive');
    this.now = opts.now ?? (() => Date.now());
  }

  private log(type: EscrowEventType, keyRef: string, requestId?: string, actor?: string): void {
    this.events.push({ at: new Date(this.now()).toISOString(), type, keyRef, requestId, actor });
  }

  deposit(keyRef: string, sealed: string): void {
    if (!keyRef || !sealed) throw new EscrowError('INVALID', 'keyRef and sealed are required');
    this.deposits.set(keyRef, sealed);
    this.log('deposited', keyRef);
  }

  requestRecovery(keyRef: string, requestedBy: string, reason: string): string {
    if (!this.deposits.has(keyRef)) throw new EscrowError('NOT_FOUND', 'No escrow deposit for this key');
    if (!requestedBy || !reason.trim()) throw new EscrowError('INVALID', 'requester and reason are required');
    const id = `req-${++this.seq}`;
    this.requests.set(id, { keyRef, requestedBy, reason, createdAt: this.now(), approvers: new Set(), denied: false, released: false });
    this.log('requested', keyRef, id, requestedBy);
    return id;
  }

  private live(id: string): Req {
    const r = this.requests.get(id);
    if (!r) throw new EscrowError('NOT_FOUND', 'Unknown request');
    if (r.released) throw new EscrowError('ALREADY_RELEASED', 'Request already used');
    if (this.now() - r.createdAt > this.opts.ttlMs) {
      this.log('expired', r.keyRef, id);
      throw new EscrowError('EXPIRED', 'Request expired');
    }
    return r;
  }

  approve(requestId: string, approver: string): void {
    const r = this.live(requestId);
    if (r.denied) throw new EscrowError('INVALID', 'Request was denied');
    if (approver === r.requestedBy) throw new EscrowError('SELF_APPROVAL', 'Requester cannot approve');
    if (r.approvers.has(approver)) throw new EscrowError('DUPLICATE_APPROVAL', 'Approver already approved');
    r.approvers.add(approver);
    this.log('approved', r.keyRef, requestId, approver);
  }

  deny(requestId: string, approver: string): void {
    const r = this.live(requestId);
    r.denied = true;
    this.log('denied', r.keyRef, requestId, approver);
  }

  release(requestId: string): string {
    const r = this.live(requestId);
    if (r.denied) throw new EscrowError('INVALID', 'Request was denied');
    if (r.approvers.size < this.opts.threshold) throw new EscrowError('THRESHOLD_NOT_MET', 'Not enough approvals');
    r.released = true;
    this.log('released', r.keyRef, requestId, r.requestedBy);
    return this.deposits.get(r.keyRef) as string;
  }
}
