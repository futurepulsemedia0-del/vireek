// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { KmsError, tenantContext } from './kms';
import { EscrowError, LocalTestEscrow, LocalTestKeyProvider } from './keyProtection';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ctx = tenantContext(OWNER);

async function provider() {
  const p = new LocalTestKeyProvider({ acknowledgeTestOnly: true });
  await p.createKey('k1');
  await p.createKey('k2');
  return p;
}

describe('LocalTestKeyProvider', () => {
  it('round-trips a generated data key', async () => {
    const p = await provider();
    const dk = await p.generateDataKey('k1', ctx);
    expect(dk.plaintext.byteLength).toBe(32);
    expect(Array.from(await p.unwrap('k1', dk.wrapped, ctx))).toEqual(Array.from(dk.plaintext));
  });

  it('rejects a different tenant context, a different key, and tampering', async () => {
    const p = await provider();
    const dk = await p.generateDataKey('k1', ctx);
    await expect(p.unwrap('k1', dk.wrapped, tenantContext(OTHER))).rejects.toMatchObject({ code: 'INVALID_CIPHERTEXT' });
    await expect(p.unwrap('k2', dk.wrapped, ctx)).rejects.toMatchObject({ code: 'INVALID_CIPHERTEXT' });
    const [a, iv, ct] = dk.wrapped.split('.');
    const flipped = (ct[0] === 'A' ? 'B' : 'A') + ct.slice(1);
    await expect(p.unwrap('k1', `${a}.${iv}.${flipped}`, ctx)).rejects.toBeInstanceOf(KmsError);
    await expect(p.unwrap('k1', 'garbage', ctx)).rejects.toMatchObject({ code: 'INVALID_CIPHERTEXT' });
  });

  it('is context-order independent', async () => {
    const p = await provider();
    const dk = await p.generateDataKey('k1', { a: '1', b: '2' });
    expect((await p.unwrap('k1', dk.wrapped, { b: '2', a: '1' })).byteLength).toBe(32);
  });

  it('crypto-shreds: disabled key refuses, re-enable restores', async () => {
    const p = await provider();
    const dk = await p.generateDataKey('k1', ctx);
    p.setState('k1', 'disabled');
    await expect(p.unwrap('k1', dk.wrapped, ctx)).rejects.toMatchObject({ code: 'KEY_DISABLED' });
    await expect(p.generateDataKey('k1', ctx)).rejects.toMatchObject({ code: 'KEY_DISABLED' });
    p.setState('k1', 'enabled');
    expect((await p.unwrap('k1', dk.wrapped, ctx)).byteLength).toBe(32);
  });

  it('reports unknown keys', async () => {
    const p = await provider();
    await expect(p.keyState('nope')).rejects.toMatchObject({ code: 'KEY_NOT_FOUND' });
    await expect(p.generateDataKey('nope', ctx)).rejects.toMatchObject({ code: 'KEY_NOT_FOUND' });
  });

  it('rewraps to a new key; old key can then be retired', async () => {
    const p = await provider();
    const dk = await p.generateDataKey('k1', ctx);
    const moved = await p.rewrap('k1', 'k2', dk.wrapped, ctx);
    p.setState('k1', 'disabled');
    expect(Array.from(await p.unwrap('k2', moved, ctx))).toEqual(Array.from(dk.plaintext));
  });

  it('rewrap fails closed when the target is unusable', async () => {
    const p = await provider();
    const dk = await p.generateDataKey('k1', ctx);
    p.setState('k2', 'pending_deletion');
    await expect(p.rewrap('k1', 'k2', dk.wrapped, ctx)).rejects.toMatchObject({ code: 'KEY_DISABLED' });
  });

  it('requires the test-only acknowledgement', () => {
    expect(() => new LocalTestKeyProvider({} as never)).toThrow();
  });
});

describe('LocalTestEscrow', () => {
  const mk = (t0 = 0) => {
    let now = t0;
    const e = new LocalTestEscrow({ acknowledgeTestOnly: true, threshold: 2, ttlMs: 1000, now: () => now });
    return { e, advance: (ms: number) => { now += ms; } };
  };

  it('releases only after threshold distinct non-requester approvals, once', () => {
    const { e } = mk();
    e.deposit('k1', 'sealed-blob');
    const id = e.requestRecovery('k1', 'alice', 'region outage');
    expect(() => e.release(id)).toThrowError(expect.objectContaining({ code: 'THRESHOLD_NOT_MET' }));
    e.approve(id, 'bob');
    expect(() => e.release(id)).toThrowError(expect.objectContaining({ code: 'THRESHOLD_NOT_MET' }));
    e.approve(id, 'carol');
    expect(e.release(id)).toBe('sealed-blob');
    expect(() => e.release(id)).toThrowError(expect.objectContaining({ code: 'ALREADY_RELEASED' }));
    expect(e.events.map((x) => x.type)).toEqual(['deposited', 'requested', 'approved', 'approved', 'released']);
  });

  it('blocks self-approval and duplicate approval', () => {
    const { e } = mk();
    e.deposit('k1', 's');
    const id = e.requestRecovery('k1', 'alice', 'r');
    expect(() => e.approve(id, 'alice')).toThrowError(expect.objectContaining({ code: 'SELF_APPROVAL' }));
    e.approve(id, 'bob');
    expect(() => e.approve(id, 'bob')).toThrowError(expect.objectContaining({ code: 'DUPLICATE_APPROVAL' }));
    expect(() => e.release(id)).toThrowError(expect.objectContaining({ code: 'THRESHOLD_NOT_MET' }));
  });

  it('expires and honours denial', () => {
    const { e, advance } = mk();
    e.deposit('k1', 's');
    const a = e.requestRecovery('k1', 'alice', 'r');
    e.approve(a, 'bob'); e.approve(a, 'carol');
    advance(1001);
    expect(() => e.release(a)).toThrowError(expect.objectContaining({ code: 'EXPIRED' }));
    const b = e.requestRecovery('k1', 'alice', 'r');
    e.deny(b, 'bob');
    expect(() => e.approve(b, 'carol')).toThrow(EscrowError);
    expect(() => e.release(b)).toThrow(EscrowError);
  });

  it('validates inputs', () => {
    const { e } = mk();
    expect(() => e.requestRecovery('missing', 'alice', 'r')).toThrowError(expect.objectContaining({ code: 'NOT_FOUND' }));
    e.deposit('k1', 's');
    expect(() => e.requestRecovery('k1', 'alice', '  ')).toThrowError(expect.objectContaining({ code: 'INVALID' }));
    expect(() => new LocalTestEscrow({ acknowledgeTestOnly: true, threshold: 1, ttlMs: 1 })).toThrow(EscrowError);
  });
});
