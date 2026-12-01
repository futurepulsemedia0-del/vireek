// supabase/functions/_shared/sidecar/http.ts
export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const jsonRes = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Reads a JSON object body with a hard size cap; never throws. */
export async function readJsonBody(req: Request, maxBytes = 1_500_000): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; res: Response }> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > maxBytes) return { ok: false, res: jsonRes({ error: 'payload_too_large' }, 413) };
  let text: string;
  try {
    text = await req.text();
  } catch {
    return { ok: false, res: jsonRes({ error: 'invalid_body' }, 400) };
  }
  if (text.length > maxBytes) return { ok: false, res: jsonRes({ error: 'payload_too_large' }, 413) };
  try {
    const v: unknown = JSON.parse(text);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ok: false, res: jsonRes({ error: 'invalid_body' }, 400) };
    return { ok: true, body: v as Record<string, unknown> };
  } catch {
    return { ok: false, res: jsonRes({ error: 'invalid_json' }, 400) };
  }
}
