export interface BaselinePayload {
  readonly version: number;
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly metrics: Readonly<Record<string, number | null>>;
}
export interface BaselineSnapshot extends BaselinePayload {
  readonly sha256: string;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

export async function buildBaselineSnapshot(p: BaselinePayload): Promise<BaselineSnapshot> {
  const sha256 = await sha256Hex(canonicalJson(p));
  return deepFreeze({ ...p, metrics: { ...p.metrics }, sha256 });
}

export async function verifyBaseline(s: BaselineSnapshot): Promise<boolean> {
  const { sha256, ...payload } = s;
  return (await sha256Hex(canonicalJson(payload))) === sha256;
}
