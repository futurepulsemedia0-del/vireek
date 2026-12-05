// supabase/functions/status-api/contract.ts
//
// SINGLE SOURCE OF TRUTH for the public status API (no auth):
//   GET /status/v1/summary     overall + per-component state, 90-day daily history, active incidents, maintenance
//   GET /status/v1/incidents   incidents of the last 1..90 days, newest first, keyset-paginated
//
// Pure module (no Deno / npm imports): the edge function, the unit tests and
// scripts/openapi-status.mjs all import it. Published spec: /openapi-status.json
// (regenerate with `npm run openapi:status:generate`).

export const STATUS_API_VERSION = '1.0.0';
export const SPEC_PUBLIC_PATH = '/openapi-status.json';

/** Public URL (served through the site's edge proxy, see vercel.json) and the direct Supabase URL. */
export const PUBLIC_SERVER_URL = 'https://vireek.com/status/v1';
export const DIRECT_SERVER_URL = 'https://tagpfcwwxnmsmjneciqh.supabase.co/functions/v1/status-api/v1';

export const RATE_LIMIT_PER_MINUTE = 120;
export const WINDOW_DAYS = 90;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

export const COMPONENT_STATUSES = ['operational', 'degraded', 'outage', 'maintenance'] as const;
export const HISTORY_STATUSES = ['operational', 'degraded', 'outage', 'no_data'] as const;
export const INCIDENT_IMPACTS = ['minor', 'major'] as const;
export const INCIDENT_STATUSES = ['investigating', 'monitoring', 'resolved'] as const;
export const INCIDENT_STATE_FILTERS = ['all', 'active', 'resolved'] as const;

export const COMPONENT_ID_RE = /^[a-z0-9_-]{2,64}$/;
/** `<UTC timestamp with 6 fractional digits>_<uuid>`, produced by public_status_incidents_v1(). */
export const CURSOR_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/* ------------------------------------------------------------------ */
/*  Routing                                                            */
/* ------------------------------------------------------------------ */

export type StatusRoute = 'summary' | 'incidents';

/**
 * Accepts `/v1/<route>` optionally preceded by ONE function/proxy segment (`status-api` or `status`).
 * Anything else is a 404, so the function cannot grow a route this file does not describe.
 */
export function resolveRoute(pathname: string): StatusRoute | null {
  const segs = pathname.split('/').filter(Boolean);
  const v = segs.lastIndexOf('v1');
  if (v < 0 || v > 1) return null;
  if (v === 1 && segs[0] !== 'status-api' && segs[0] !== 'status') return null;
  const rest = segs.slice(v + 1);
  if (rest.length !== 1) return null;
  return rest[0] === 'summary' || rest[0] === 'incidents' ? rest[0] : null;
}

/* ------------------------------------------------------------------ */
/*  Query validation                                                   */
/* ------------------------------------------------------------------ */

export interface IncidentsQuery {
  days: number;
  limit: number;
  component: string | null;
  state: (typeof INCIDENT_STATE_FILTERS)[number];
  beforeTs: string | null;
  beforeId: string | null;
}
export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

function readSingle(params: URLSearchParams, name: string): { ok: true; value: string | null } | { ok: false; message: string } {
  const all = params.getAll(name);
  if (all.length > 1) return { ok: false, message: `Parameter "${name}" may only be given once.` };
  return { ok: true, value: all.length ? all[0] : null };
}

function readInt(raw: string | null, name: string, min: number, max: number, dflt: number): Parsed<number> {
  if (raw === null) return { ok: true, value: dflt };
  if (!/^\d{1,4}$/.test(raw)) return { ok: false, message: `"${name}" must be an integer between ${min} and ${max}.` };
  const n = Number(raw);
  if (n < min || n > max) return { ok: false, message: `"${name}" must be an integer between ${min} and ${max}.` };
  return { ok: true, value: n };
}

/** The summary endpoint takes no parameters; rejecting extras also stops cache-busting query strings. */
export function parseSummaryQuery(params: URLSearchParams): Parsed<true> {
  for (const k of params.keys()) return { ok: false, message: `Unknown parameter "${k.slice(0, 40)}". This endpoint takes no parameters.` };
  return { ok: true, value: true };
}

export function parseIncidentsQuery(params: URLSearchParams): Parsed<IncidentsQuery> {
  const allowed = new Set(['days', 'limit', 'cursor', 'component', 'state']);
  for (const k of params.keys()) if (!allowed.has(k)) return { ok: false, message: `Unknown parameter "${k.slice(0, 40)}". Allowed: days, limit, cursor, component, state.` };

  const rawDays = readSingle(params, 'days'); if (!rawDays.ok) return rawDays;
  const rawLimit = readSingle(params, 'limit'); if (!rawLimit.ok) return rawLimit;
  const rawCursor = readSingle(params, 'cursor'); if (!rawCursor.ok) return rawCursor;
  const rawComponent = readSingle(params, 'component'); if (!rawComponent.ok) return rawComponent;
  const rawState = readSingle(params, 'state'); if (!rawState.ok) return rawState;

  const days = readInt(rawDays.value, 'days', 1, WINDOW_DAYS, WINDOW_DAYS); if (!days.ok) return days;
  const limit = readInt(rawLimit.value, 'limit', 1, MAX_LIMIT, DEFAULT_LIMIT); if (!limit.ok) return limit;

  if (rawComponent.value !== null && !COMPONENT_ID_RE.test(rawComponent.value)) {
    return { ok: false, message: '"component" must be 2-64 characters of a-z, 0-9, "_" or "-".' };
  }
  const state = rawState.value ?? 'all';
  if (!(INCIDENT_STATE_FILTERS as readonly string[]).includes(state)) {
    return { ok: false, message: `"state" must be one of: ${INCIDENT_STATE_FILTERS.join(', ')}.` };
  }
  let beforeTs: string | null = null;
  let beforeId: string | null = null;
  if (rawCursor.value !== null) {
    const m = CURSOR_RE.exec(rawCursor.value);
    if (!m || Number.isNaN(Date.parse(m[1]))) return { ok: false, message: '"cursor" is not a valid cursor. Use the next_cursor value from a previous response.' };
    beforeTs = m[1];
    beforeId = m[2];
  }
  return {
    ok: true,
    value: { days: days.value, limit: limit.value, component: rawComponent.value, state: state as IncidentsQuery['state'], beforeTs, beforeId },
  };
}

/* ------------------------------------------------------------------ */
/*  OpenAPI 3.1                                                        */
/* ------------------------------------------------------------------ */

type Json = Record<string, unknown>;
export interface StatusOpenApiSpec extends Json {
  openapi: string;
  info: Json;
  servers: { url: string; description: string }[];
  tags: { name: string; description: string }[];
  paths: Record<string, Record<string, Json>>;
  components: { schemas: Record<string, Json>; headers: Record<string, Json>; responses: Record<string, Json> };
}

const ts = (description: string): Json => ({ type: 'string', format: 'date-time', description });
const tsOrNull = (description: string): Json => ({ type: ['string', 'null'], format: 'date-time', description });
const ref = (name: string): Json => ({ $ref: `#/components/schemas/${name}` });
const jsonContent = (schema: Json, example?: unknown): Json => ({ 'application/json': { schema, ...(example === undefined ? {} : { example }) } });

const SUMMARY_EXAMPLE = {
  generated_at: '2026-11-26T09:00:00.000Z',
  status: 'degraded',
  window_days: 90,
  uptime_basis: 'reported_incidents',
  components: [
    {
      id: 'voice-ai', name: 'Sarah — AI Voice Receptionist', description: 'Answering inbound calls, holding natural conversation, and capturing job details 24/7.',
      status: 'degraded', tracked_since: '2026-08-01T00:00:00.000Z', uptime_percent: 99.982,
      history: [{ date: '2026-11-25', status: 'operational', outage_minutes: 0 }, { date: '2026-11-26', status: 'degraded', outage_minutes: 0 }],
    },
  ],
  active_incidents: [
    {
      id: '3f0a6a52-6c0e-4c53-9a4d-0b8f0c6c1d11', title: 'Example incident', impact: 'minor', status: 'monitoring', component_id: 'voice-ai',
      summary: 'Example summary.', started_at: '2026-11-26T08:10:00.000Z', resolved_at: null,
      updates: [{ status: 'monitoring', message: 'Example update.', at: '2026-11-26T08:40:00.000Z' }],
    },
  ],
  scheduled_maintenance: [],
  synthetic_probes: { voice_availability_30d: 99.912, samples_30d: 4320 },
};

export function buildCodeSamples(url: string): { lang: string; label: string; source: string }[] {
  return [
    { lang: 'Shell', label: 'cURL', source: `curl -sS "${url}"` },
    { lang: 'JavaScript', label: 'fetch', source: `const res = await fetch("${url}");\nconst body = await res.json();` },
    { lang: 'Python', label: 'requests', source: `import requests\n\nbody = requests.get("${url}", timeout=10).json()` },
  ];
}

const COMMON_HEADERS = {
  'X-Request-Id': { $ref: '#/components/headers/XRequestId' },
  'Access-Control-Allow-Origin': { $ref: '#/components/headers/AccessControlAllowOrigin' },
};

export function buildOpenApiSpec(baseUrl: string = PUBLIC_SERVER_URL): StatusOpenApiSpec {
  const cacheHeaders = {
    'Cache-Control': { $ref: '#/components/headers/CacheControl' },
    ETag: { $ref: '#/components/headers/ETag' },
    ...COMMON_HEADERS,
  };
  const errorResponse = (description: string, extra: Json = {}): Json => ({
    description,
    headers: { ...COMMON_HEADERS, ...extra },
    content: jsonContent(ref('Error')),
  });

  return {
    openapi: '3.1.0',
    info: {
      title: 'Vireek Status API',
      summary: 'Public, read-only service status: current state, 90-day history and incidents.',
      version: STATUS_API_VERSION,
      description: [
        'Machine-readable version of the Vireek status page. No authentication, no API key.',
        '',
        `**Rate limit** — ${RATE_LIMIT_PER_MINUTE} requests per minute per client. Exceeding it returns \`429\` with a \`Retry-After\` header. Responses are cacheable (\`Cache-Control\`, \`ETag\`); please poll no more than once every 30 seconds and send \`If-None-Match\`.`,
        '',
        `**Uptime** — \`uptime_percent\` is derived from incidents Vireek has reported (\`major\` impact counts as downtime, \`minor\` as degraded with no downtime). It is not an independent probe of every component. Days before a component was tracked are \`no_data\`.`,
        '',
        '**CORS** — any origin may call this API from a browser (`GET`, `HEAD`, `OPTIONS`).',
        '',
        '**Data minimisation** — responses contain no customer, tenant, phone number, region or staff identifiers.',
      ].join('\n'),
      contact: { name: 'Vireek Developers', url: 'https://vireek.com/status' },
    },
    servers: [
      { url: baseUrl, description: 'Vireek status API' },
      ...(baseUrl === DIRECT_SERVER_URL ? [] : [{ url: DIRECT_SERVER_URL, description: 'Direct edge-function URL (same API)' }]),
    ],
    tags: [
      { name: 'Status', description: 'Current service status and 90-day history.' },
      { name: 'Incidents', description: 'Incident history with updates.' },
    ],
    paths: {
      '/summary': {
        get: {
          operationId: 'getStatusSummary',
          summary: 'Current status of every component, with 90 days of daily history.',
          description:
            'Returns the overall status, the status of each component, a day-by-day history (UTC days, oldest first) and uptime for the last 90 days, ' +
            'all active incidents and upcoming or in-progress maintenance. Takes no query parameters; any parameter returns `400`.',
          tags: ['Status'],
          security: [],
          'x-required-scope': 'none',
          'x-codeSamples': buildCodeSamples(`${baseUrl}/summary`),
          responses: {
            '200': { description: 'Current status.', headers: cacheHeaders, content: jsonContent(ref('StatusSummary'), SUMMARY_EXAMPLE) },
            '304': { description: 'Not modified (the `If-None-Match` value still matches).', headers: cacheHeaders },
            '400': { $ref: '#/components/responses/BadRequest' },
            '429': { $ref: '#/components/responses/RateLimited' },
            '503': { $ref: '#/components/responses/Unavailable' },
          },
        },
      },
      '/incidents': {
        get: {
          operationId: 'listStatusIncidents',
          summary: 'Incidents of the last 1 to 90 days, newest first (cursor-paginated).',
          description:
            'Lists incidents that started or were still open within the window, newest first, each with its updates (newest first). ' +
            'Pass `next_cursor` back as `cursor` for the next page. `next_cursor` is `null` on the last page.',
          tags: ['Incidents'],
          security: [],
          'x-required-scope': 'none',
          'x-codeSamples': buildCodeSamples(`${baseUrl}/incidents?limit=${DEFAULT_LIMIT}`),
          parameters: [
            { name: 'days', in: 'query', required: false, description: `Window in days (1-${WINDOW_DAYS}).`, schema: { type: 'integer', minimum: 1, maximum: WINDOW_DAYS, default: WINDOW_DAYS } },
            { name: 'limit', in: 'query', required: false, description: `Page size (1-${MAX_LIMIT}).`, schema: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT } },
            { name: 'cursor', in: 'query', required: false, description: 'Opaque cursor from the previous page (`next_cursor`).', schema: { type: 'string', pattern: CURSOR_RE.source } },
            { name: 'component', in: 'query', required: false, description: 'Only incidents of this component id, e.g. `voice-ai`.', schema: { type: 'string', pattern: COMPONENT_ID_RE.source } },
            { name: 'state', in: 'query', required: false, description: '`active` = not yet resolved, `resolved`, or `all`.', schema: { type: 'string', enum: [...INCIDENT_STATE_FILTERS], default: 'all' } },
          ],
          responses: {
            '200': {
              description: 'A page of incidents.',
              headers: cacheHeaders,
              content: jsonContent(ref('IncidentList'), { generated_at: '2026-11-26T09:00:00.000Z', window_days: 90, incidents: SUMMARY_EXAMPLE.active_incidents, next_cursor: null }),
            },
            '304': { description: 'Not modified (the `If-None-Match` value still matches).', headers: cacheHeaders },
            '400': { $ref: '#/components/responses/BadRequest' },
            '429': { $ref: '#/components/responses/RateLimited' },
            '503': { $ref: '#/components/responses/Unavailable' },
          },
        },
      },
    },
    components: {
      headers: {
        CacheControl: { description: 'Public caching directives. Errors are `no-store`.', schema: { type: 'string' } },
        ETag: { description: 'Weak validator of the payload (ignores `generated_at`). Send it back as `If-None-Match`.', schema: { type: 'string' } },
        XRequestId: { description: 'Request id, useful when contacting support.', schema: { type: 'string', format: 'uuid' } },
        AccessControlAllowOrigin: { description: 'Always `*`.', schema: { type: 'string' } },
        RetryAfter: { description: 'Seconds to wait before retrying.', schema: { type: 'integer' } },
      },
      responses: {
        BadRequest: errorResponse('Unknown or repeated parameter, or a value out of range.') as unknown as Json,
        RateLimited: errorResponse('Rate limit exceeded.', { 'Retry-After': { $ref: '#/components/headers/RetryAfter' } }) as unknown as Json,
        Unavailable: errorResponse('Status data is temporarily unavailable. Retry after the `Retry-After` interval.', { 'Retry-After': { $ref: '#/components/headers/RetryAfter' } }) as unknown as Json,
      },
      schemas: {
        Error: {
          type: 'object',
          required: ['error', 'message'],
          properties: {
            error: { type: 'string', enum: ['bad_request', 'not_found', 'method_not_allowed', 'rate_limited', 'unavailable'], description: 'Stable machine-readable code.' },
            message: { type: 'string', description: 'Human-readable explanation.' },
          },
        },
        HistoryDay: {
          type: 'object',
          required: ['date', 'status', 'outage_minutes'],
          properties: {
            date: { type: 'string', format: 'date', description: 'UTC day.' },
            status: { type: 'string', enum: [...HISTORY_STATUSES], description: 'Worst state that day. `no_data` = the component was not tracked yet.' },
            outage_minutes: { type: ['integer', 'null'], description: 'Minutes of major-impact incident time that day (null for no_data).' },
          },
        },
        Component: {
          type: 'object',
          required: ['id', 'name', 'description', 'status', 'tracked_since', 'uptime_percent', 'history'],
          properties: {
            id: { type: 'string', pattern: COMPONENT_ID_RE.source },
            name: { type: 'string' },
            description: { type: ['string', 'null'] },
            status: { type: 'string', enum: [...COMPONENT_STATUSES] },
            tracked_since: ts('Start of this component’s history. Earlier days are `no_data`.'),
            uptime_percent: { type: ['number', 'null'], minimum: 0, maximum: 100, description: 'Percent of tracked time without a major incident (see `uptime_basis`). null until one full day is tracked.' },
            history: { type: 'array', maxItems: WINDOW_DAYS, items: ref('HistoryDay'), description: 'Oldest first, at most 90 UTC days, today included.' },
          },
        },
        IncidentUpdate: {
          type: 'object',
          required: ['status', 'message', 'at'],
          properties: {
            status: { type: 'string', enum: [...INCIDENT_STATUSES] },
            message: { type: 'string' },
            at: ts('When the update was posted.'),
          },
        },
        Incident: {
          type: 'object',
          required: ['id', 'title', 'impact', 'status', 'component_id', 'summary', 'started_at', 'resolved_at', 'updates'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            impact: { type: 'string', enum: [...INCIDENT_IMPACTS] },
            status: { type: 'string', enum: [...INCIDENT_STATUSES] },
            component_id: { type: 'string' },
            summary: { type: 'string' },
            started_at: ts('When the incident started.'),
            resolved_at: tsOrNull('When it was resolved, or null while open.'),
            updates: { type: 'array', maxItems: 50, items: ref('IncidentUpdate'), description: 'Newest first, at most 50.' },
          },
        },
        Maintenance: {
          type: 'object',
          required: ['id', 'title', 'summary', 'component_id', 'starts_at', 'ends_at', 'status'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            summary: { type: 'string' },
            component_id: { type: ['string', 'null'], description: 'null = platform-wide.' },
            starts_at: ts('Window start.'),
            ends_at: ts('Window end.'),
            status: { type: 'string', enum: ['scheduled', 'in_progress'] },
          },
        },
        StatusSummary: {
          type: 'object',
          required: ['generated_at', 'status', 'window_days', 'uptime_basis', 'components', 'active_incidents', 'scheduled_maintenance', 'synthetic_probes'],
          properties: {
            generated_at: ts('When the payload was computed.'),
            status: { type: 'string', enum: [...COMPONENT_STATUSES], description: 'Worst current state across all components and open incidents.' },
            window_days: { type: 'integer', const: WINDOW_DAYS },
            uptime_basis: { type: 'string', const: 'reported_incidents', description: 'How `uptime_percent` is derived.' },
            components: { type: 'array', items: ref('Component') },
            active_incidents: { type: 'array', maxItems: 20, items: ref('Incident') },
            scheduled_maintenance: { type: 'array', items: ref('Maintenance'), description: 'In progress now, or starting within 30 days.' },
            synthetic_probes: {
              type: 'object',
              required: ['voice_availability_30d', 'samples_30d'],
              properties: {
                voice_availability_30d: { type: ['number', 'null'], description: 'Percent of successful synthetic voice probes in 30 days; null below 20 samples.' },
                samples_30d: { type: 'integer' },
              },
            },
          },
        },
        IncidentList: {
          type: 'object',
          required: ['generated_at', 'window_days', 'incidents', 'next_cursor'],
          properties: {
            generated_at: ts('When the payload was computed.'),
            window_days: { type: 'integer', minimum: 1, maximum: WINDOW_DAYS },
            incidents: { type: 'array', maxItems: MAX_LIMIT, items: ref('Incident') },
            next_cursor: { type: ['string', 'null'], description: 'Pass as `cursor` for the next page; null on the last page.' },
          },
        },
      },
    },
  };
}

export function serializeSpec(spec: StatusOpenApiSpec): string {
  return `${JSON.stringify(spec, null, 2)}\n`;
}

/* ---- spec self-check (mirrors the Spectral rules in .spectral.yaml) ---- */

function resolvePointer(root: unknown, pointer: string): unknown {
  if (!pointer.startsWith('#/')) return undefined;
  return pointer.slice(2).split('/').reduce<unknown>((acc, part) => (acc && typeof acc === 'object' ? (acc as Json)[part] : undefined), root);
}

function walk(node: unknown, visit: (key: string, value: unknown, path: string) => void, path = '#'): void {
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node as Json)) {
    visit(k, v, `${path}/${k}`);
    walk(v, visit, `${path}/${k}`);
  }
}

export function validateSpec(spec: StatusOpenApiSpec): string[] {
  const problems: string[] = [];
  if (!/^3\.1\.\d+$/.test(spec.openapi)) problems.push(`openapi must be 3.1.x, got "${spec.openapi}"`);
  if (!spec.servers.length) problems.push('servers must not be empty');
  if (!(spec.info.contact as Json | undefined)?.url) problems.push('info.contact is required');

  walk(spec, (key, value, path) => {
    if (key === 'nullable') problems.push(`${path}: "nullable" is OpenAPI 3.0, use a type array`);
    if (key === '$ref' && typeof value === 'string' && resolvePointer(spec, value) === undefined) problems.push(`${path}: unresolved $ref ${value}`);
  });

  const ids = new Set<string>();
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, raw] of Object.entries(methods)) {
      const op = raw as Json;
      const where = `${method.toUpperCase()} ${path}`;
      if (method !== 'get') problems.push(`${where}: this API is GET-only`);
      for (const f of ['operationId', 'description', 'summary'] as const) if (typeof op[f] !== 'string' || !op[f]) problems.push(`${where}: missing ${f}`);
      if (ids.has(String(op.operationId))) problems.push(`${where}: duplicate operationId`);
      ids.add(String(op.operationId));
      if (!Array.isArray(op.tags) || !op.tags.length) problems.push(`${where}: missing tags`);
      if (!op['x-required-scope']) problems.push(`${where}: missing x-required-scope`);
      if (!Array.isArray(op['x-codeSamples']) || !op['x-codeSamples'].length) problems.push(`${where}: missing x-codeSamples`);
      if (!Array.isArray(op.security) || op.security.length !== 0) problems.push(`${where}: public endpoint must declare security: []`);
      const responses = op.responses as Json;
      for (const code of ['200', '429', '503']) if (!responses[code]) problems.push(`${where}: missing ${code} response`);
    }
  }
  for (const [name, schema] of Object.entries(spec.components.schemas)) {
    const s = schema as { required?: string[]; properties?: Json };
    for (const r of s.required ?? []) if (!s.properties || !(r in s.properties)) problems.push(`schema ${name}: required "${r}" is not a declared property`);
  }
  return problems;
}
