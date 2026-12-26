// supabase/functions/api-v1/contract.ts
//
// SINGLE SOURCE OF TRUTH for the public `api-v1` contract.
//
//   index.ts            routes, scopes, limits and validation come from here
//   src/lib/openapi.ts  the OpenAPI 3.1 document + Postman collection come from here
//   public/openapi.json the published spec is generated from here (npm run openapi:generate)
//   CI (openapi:check)  fails when index.ts, this file and public/openapi.json disagree
//
// Deliberately PURE: no imports and no Deno / DOM / Node globals, so the same
// file runs in the Deno edge function, in Vite/Vitest and in plain Node >= 22.18.
// Keep it that way — an import here breaks the generator script.

export const API_VERSION = '1.0.0';
export const RATE_LIMIT_PER_MINUTE = 120;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;
export const SPEC_PUBLIC_PATH = '/openapi.json';
const TEMPLATE_SERVER_URL = 'https://{projectRef}.supabase.co/functions/v1/api-v1';

/* ------------------------------------------------------------------ */
/*  Resource definitions (routes + scopes + response schemas)           */
/* ------------------------------------------------------------------ */

export type FieldType = 'string' | 'integer' | 'number' | 'boolean' | 'array' | 'object';
export type ApiResourceName = 'calls' | 'leads' | 'jobs';

export interface FieldDef {
  name: string;
  type: FieldType;
  format?: 'uuid' | 'date-time';
  nullable?: boolean;
  description: string;
}

export interface ResourceDef {
  name: ApiResourceName;
  /** Postgres table the edge function reads. */
  table: string;
  schema: 'Call' | 'Lead' | 'Job';
  tag: 'Calls' | 'Leads' | 'Jobs';
  scope: string;
  description: string;
  fields: FieldDef[];
}

const id = (description: string, nullable = false): Omit<FieldDef, 'name'> => ({ type: 'string', format: 'uuid', nullable, description });
const text = (description: string, nullable = true): Omit<FieldDef, 'name'> => ({ type: 'string', nullable, description });
const stamp = (description: string, nullable = false): Omit<FieldDef, 'name'> => ({ type: 'string', format: 'date-time', nullable, description });
const f = (name: string, def: Omit<FieldDef, 'name'>): FieldDef => ({ name, ...def });
const customData: Omit<FieldDef, 'name'> = { type: 'object', description: 'Your custom field values, keyed by field key (see the custom fields settings).' };

export const RESOURCES: ResourceDef[] = [
  {
    name: 'calls',
    table: 'calls',
    schema: 'Call',
    tag: 'Calls',
    scope: 'calls:read',
    description: 'Inbound calls handled by your AI receptionist — recordings, transcripts, summaries and sentiment.',
    fields: [
      f('id', id('Unique call ID.')),
      f('user_id', id('Owning account ID.')),
      f('external_id', text('ID of the call in the telephony provider.')),
      f('caller_phone', text('Caller phone number.')),
      f('caller_name', text('Caller name, when captured.')),
      f('call_datetime', stamp('When the call happened.')),
      f('duration_seconds', { type: 'integer', nullable: true, description: 'Call length in seconds.' }),
      f('summary', text('AI-written summary of the call.')),
      f('transcript', text('Full call transcript.')),
      f('recording_url', text('URL of the call recording.')),
      f('is_emergency', { type: 'boolean', description: 'True when the call was flagged as an emergency.' }),
      f('sentiment', text('Caller sentiment label.')),
      f('call_score', { type: 'integer', nullable: true, description: 'AI call-quality score from 0 to 100; null until the call has been scored.' }),
      f('lead_score', { type: 'integer', nullable: true, description: 'AI lead-quality score from 0 to 100; null until the call has been scored.' }),
      f('intent', text('Detected caller intent as a snake_case label, e.g. quote_request.')),
      f('booking_outcome', text('One of booked, not_booked, already_scheduled, not_applicable; null until scored.')),
      f('score_status', text('Scoring state: scoring, pending_retry, scored, failed or skipped; null when scoring has not been attempted yet.')),
      f('scored_at', stamp('When the call was scored.', true)),
      f('score_rubric_version', { type: 'integer', nullable: true, description: 'Version of the scoring rubric that produced the scores.' }),
      f('status', text('Pipeline status, e.g. new_lead or booked.', false)),
      f('tags', { type: 'array', description: 'Free-form tags.' }),
      f('customer_id', id('Linked customer ID.', true)),
      f('created_at', stamp('When the record was created.')),
    ],
  },
  {
    name: 'leads',
    table: 'leads',
    schema: 'Lead',
    tag: 'Leads',
    scope: 'leads:read',
    description: 'Leads captured from calls.',
    fields: [
      f('id', id('Unique lead ID.')),
      f('user_id', id('Owning account ID.')),
      f('call_id', id('Call this lead came from.', true)),
      f('name', text('Lead name.', false)),
      f('phone', text('Lead phone number.')),
      f('email', text('Lead email address.')),
      f('service_interested', text('Service the lead asked about.')),
      f('notes', text('Free-form notes.')),
      f('stage', text('Pipeline stage, e.g. new.', false)),
      f('tags', { type: 'array', description: 'Free-form tags.' }),
      f('customer_id', id('Linked customer ID.', true)),
      f('custom_data', customData),
      f('created_at', stamp('When the record was created.')),
    ],
  },
  {
    name: 'jobs',
    table: 'jobs',
    schema: 'Job',
    tag: 'Jobs',
    scope: 'jobs:read',
    description: 'Booked and scheduled jobs.',
    fields: [
      f('id', id('Unique job ID.')),
      f('user_id', id('Owning account ID.')),
      f('lead_id', id('Source lead.', true)),
      f('call_id', id('Source call.', true)),
      f('customer_id', id('Linked customer ID.', true)),
      f('customer_name', text('Customer name.', false)),
      f('service_type', text('Type of service.')),
      f('address', text('Service address.')),
      f('scheduled_datetime', stamp('Scheduled start time.', true)),
      f('assigned_technician_id', id('Assigned technician.', true)),
      f('job_status', text('Job status, e.g. scheduled.', false)),
      f('invoice_amount', { type: 'number', nullable: true, description: 'Invoice total.' }),
      f('invoice_status', text('Invoice status, e.g. not_sent.', false)),
      f('notes', text('Free-form notes.')),
      f('completed_at', stamp('When the job was completed.', true)),
      f('custom_status_id', id('Your own status for this job, when one is set. job_status always holds the standard status it counts as.', true)),
      f('custom_data', customData),
      f('created_at', stamp('When the record was created.')),
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Shared constants (edge function + spec + reference page)            */
/* ------------------------------------------------------------------ */

export const LIST_PARAMETERS = [
  { name: 'limit', type: 'integer', description: `Max rows to return (1–${MAX_LIMIT}). Defaults to ${DEFAULT_LIMIT}. Out-of-range values are clamped.` },
  { name: 'before', type: 'ISO 8601 timestamp', description: "Return rows created before this timestamp — pass the previous page's next_before. URL-encode it." },
] as const;

export const ERROR_RESPONSES: Record<string, string> = {
  '400': 'Malformed request: id is not a UUID, before is not an ISO 8601 timestamp, or a filter / fields value is invalid.',
  '401': 'Missing, invalid or revoked API key.',
  '403': "The key is missing the scope this endpoint requires, or the request IP is not on the key's allowlist.",
  '404': 'The requested record does not exist on your account.',
  '429': `Rate limit exceeded (${RATE_LIMIT_PER_MINUTE} requests/minute per key). Wait the number of seconds in the Retry-After header.`,
  '500': 'Unexpected server error.',
};

export const NOT_FOUND_MESSAGE = `Not found. Available resources: ${RESOURCES.map((r) => r.name).join(', ')}`;
/* ------------------------------------------------------------------ */
/*  Error catalog — every error the API can return, one place           */
/* ------------------------------------------------------------------ */

export const ERROR_DOC_BASE = 'https://vireek.com/developers/api-reference#error-';

export interface ErrorDef {
  code: string;
  status: number;
  cause: string;
  fix: string;
}

export const ERROR_CATALOG = [
  { code: 'missing_api_key', status: 401, cause: 'The request has no Authorization header, or it is not a Bearer token.', fix: 'Send Authorization: Bearer vrk_live_… with every request.' },
  { code: 'invalid_api_key', status: 401, cause: 'The key does not exist or has been revoked.', fix: 'Create a new key under Settings → API Keys and update your integration.' },
  { code: 'insufficient_scope', status: 403, cause: 'The key does not have the scope this endpoint requires.', fix: 'Create a key that includes the scope named in the error message (see x-required-scope in the spec).' },
  { code: 'ip_not_allowed', status: 403, cause: "The request came from an address that is not on the key's IP allowlist (or its address could not be determined).", fix: 'Add the address or CIDR range under Settings → API Keys, or clear the allowlist. The error message names the address we saw.' },
  { code: 'invalid_id', status: 400, cause: 'The id in the path is not a UUID.', fix: 'Use the id value returned by the list endpoint.' },
  { code: 'invalid_filter', status: 400, cause: 'A filter or fields value is malformed or names an unknown field (requires the public_api_v2 entitlement).', fix: 'Check the parameter against the endpoint reference: UUIDs, true/false, 1-64 safe characters, and documented field names only.' },
  { code: 'invalid_before', status: 400, cause: 'The before parameter is not an ISO 8601 timestamp.', fix: 'Pass the next_before value from the previous page, URL-encoded.' },
  { code: 'route_not_found', status: 404, cause: 'The path is not a documented resource route.', fix: 'Check the path against the API reference.' },
  { code: 'record_not_found', status: 404, cause: 'No record with this id exists on your account.', fix: 'Confirm the id and that the record belongs to the account that owns the key.' },
  { code: 'method_not_allowed', status: 405, cause: 'The API is read-only; only GET is supported.', fix: 'Use GET.' },
  { code: 'rate_limited', status: 429, cause: `More than ${RATE_LIMIT_PER_MINUTE} requests in one minute with the same key.`, fix: 'Wait the number of seconds in the Retry-After header, then retry with backoff.' },
  { code: 'quota_exceeded', status: 429, cause: "The account's monthly request quota for its API plan is used up (only when usage plans are enabled for the account).", fix: 'Wait for the Retry-After seconds (the quota resets at the start of the next UTC month) or contact support about a larger plan.' },
  { code: 'query_failed', status: 500, cause: 'The database query failed.', fix: 'Retry with backoff. If it persists, contact support with the X-Request-Id value.' },
  { code: 'server_not_configured', status: 500, cause: 'The API deployment is missing required configuration.', fix: 'Self-hosted deployments: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the function.' },
  { code: 'internal_error', status: 500, cause: 'An unexpected error occurred.', fix: 'Retry with backoff. If it persists, contact support with the X-Request-Id value.' },
] as const satisfies readonly ErrorDef[];

export type ErrorCode = (typeof ERROR_CATALOG)[number]['code'];

export function errorStatus(code: ErrorCode): number {
  return ERROR_CATALOG.find((e) => e.code === code)!.status;
}

/**
 * Consistent error JSON. `error` stays a plain string (existing clients, the CLI and the
 * request logs read it); `code`, `doc_url` and `request_id` are additive.
 */
export function errorBody(code: ErrorCode, message: string, requestId: string) {
  return { error: message, code, doc_url: `${ERROR_DOC_BASE}${code}`, request_id: requestId };
}
export function resourceByName(name: string): ResourceDef | undefined {
  return RESOURCES.find((r) => r.name === name);
}

/**
 * Column list for a resource's SELECT: exactly the documented fields (field-level allowlist).
 * Empty string = unknown resource. index.ts must never select("*").
 */
export function selectColumns(resource: string): string {
  return resourceByName(resource)?.fields.map((f) => f.name).join(',') ?? '';
}

/* ------------------------------------------------------------------ */
/*  List filters + sparse fieldsets (public_api_v2 entitlement)         */
/* ------------------------------------------------------------------ */

export type FilterKind = 'text' | 'uuid' | 'boolean';
export interface FilterParam { kind: FilterKind; description: string }

const ENTITLEMENT_NOTE = 'Requires the `public_api_v2` entitlement on the account; ignored otherwise. Not applied to test-mode keys.';

/** Every filter is an exact match on the column of the same name. */
export const FILTER_PARAMS: Record<string, FilterParam> = {
  status: { kind: 'text', description: 'Exact match on `status`.' },
  sentiment: { kind: 'text', description: 'Exact match on `sentiment`.' },
  is_emergency: { kind: 'boolean', description: 'Only emergency (`true`) or non-emergency (`false`) calls.' },
  customer_id: { kind: 'uuid', description: 'Only records linked to this customer ID.' },
  call_id: { kind: 'uuid', description: 'Only records linked to this call ID.' },
  lead_id: { kind: 'uuid', description: 'Only records linked to this lead ID.' },
  assigned_technician_id: { kind: 'uuid', description: 'Only jobs assigned to this technician ID.' },
  stage: { kind: 'text', description: 'Exact match on the lead `stage`.' },
  job_status: { kind: 'text', description: 'Exact match on `job_status`.' },
  invoice_status: { kind: 'text', description: 'Exact match on `invoice_status`.' },
};

export const RESOURCE_FILTERS: Record<string, readonly string[]> = {
  calls: ['status', 'sentiment', 'is_emergency', 'customer_id'],
  leads: ['stage', 'customer_id', 'call_id'],
  jobs: ['job_status', 'invoice_status', 'customer_id', 'assigned_technician_id', 'lead_id'],
};

export const FIELDS_PARAM_DESCRIPTION = `Comma-separated list of fields to return (data minimisation). \`id\` and \`created_at\` are always included. ${ENTITLEMENT_NOTE}`;

const TEXT_FILTER_RE = /^[A-Za-z0-9 _.:-]{1,64}$/;
const MAX_FIELDS = 40;

export type ListQuery =
  | { ok: true; filters: { column: string; value: string | boolean }[]; columns: string }
  | { ok: false; message: string };

/** True when the request uses a filter or `fields` (lets index.ts skip the entitlement lookup otherwise). */
export function usesListExtensions(resource: string, params: URLSearchParams): boolean {
  return params.has('fields') || (RESOURCE_FILTERS[resource] ?? []).some((n) => params.has(n));
}

/** Validates filters + `fields` against the contract. Unknown query parameters are ignored. */
export function parseListQuery(resource: string, params: URLSearchParams): ListQuery {
  const filters: { column: string; value: string | boolean }[] = [];
  for (const name of RESOURCE_FILTERS[resource] ?? []) {
    const values = params.getAll(name);
    if (values.length === 0) continue;
    if (values.length > 1) return { ok: false, message: `Filter ${name} may be given only once` };
    const raw = values[0];
    const kind = FILTER_PARAMS[name].kind;
    if (kind === 'boolean') {
      if (raw !== 'true' && raw !== 'false') return { ok: false, message: `Invalid ${name}: expected true or false` };
      filters.push({ column: name, value: raw === 'true' });
    } else if (kind === 'uuid') {
      if (!isUuid(raw)) return { ok: false, message: `Invalid ${name}: expected a UUID` };
      filters.push({ column: name, value: raw });
    } else {
      if (!TEXT_FILTER_RE.test(raw)) return { ok: false, message: `Invalid ${name}: 1-64 characters, letters, digits, space and _ . : -` };
      filters.push({ column: name, value: raw });
    }
  }

  let columns = selectColumns(resource);
  const fieldValues = params.getAll('fields');
  if (fieldValues.length > 1) return { ok: false, message: 'fields may be given only once' };
  if (fieldValues.length === 1) {
    const documented = new Set(resourceByName(resource)?.fields.map((f) => f.name) ?? []);
    const requested = fieldValues[0].split(',').map((f) => f.trim()).filter(Boolean);
    if (requested.length === 0 || requested.length > MAX_FIELDS) return { ok: false, message: `fields must list 1-${MAX_FIELDS} field names` };
    const unknown = requested.find((f) => !documented.has(f));
    if (unknown !== undefined) return { ok: false, message: `Unknown field "${unknown.slice(0, 40)}" for ${resource}` };
    columns = [...new Set(['id', 'created_at', ...requested])].join(',');
  }
  return { ok: true, filters, columns };
}
/** `/calls/:id` → `/calls/{id}` */
export function toOpenApiPath(path: string): string {
  return path.replace(/:([A-Za-z_]+)/g, '{$1}');
}

export function resourceOfEndpoint(ep: { path: string }): string {
  return ep.path.split('/').filter(Boolean)[0] ?? '';
}

/* ------------------------------------------------------------------ */
/*  Routing + input validation (used by index.ts)                       */
/* ------------------------------------------------------------------ */

export type RouteMatch =
  | { kind: 'not_found' }
  | { kind: 'ok'; resource: ApiResourceName; table: string; scope: string; id: string | null };

/**
 * Resolves `/api-v1/<resource>[/<id>]`. Strict: anything else (unknown resource,
 * extra segments, inherited Object keys like "constructor") is `not_found`.
 */
export function resolveRoute(pathname: string): RouteMatch {
  const segments = pathname.replace(/^\/api-v1\/?/, '').split('/').filter(Boolean);
  if (segments.length < 1 || segments.length > 2) return { kind: 'not_found' };
  const def = RESOURCES.find((r) => r.name === segments[0]);
  if (!def) return { kind: 'not_found' };
  return { kind: 'ok', resource: def.name, table: def.table, scope: def.scope, id: segments[1] ?? null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Same clamping the function always had, plus truncation of fractional values. */
export function parseLimit(raw: string | null): number {
  return Math.min(Math.max(Math.trunc(Number(raw)) || DEFAULT_LIMIT, 1), MAX_LIMIT);
}

export type BeforeParse = { ok: true; value: string | null } | { ok: false };
const BEFORE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/;

export function parseBefore(raw: string | null): BeforeParse {
  if (raw === null) return { ok: true, value: null };
  let value = raw.trim();
  if (value === '') return { ok: true, value: null };
  // A "+" in an unencoded query string arrives as " " — restore it so the
  // `next_before` we return can be pasted back as-is.
  value = value.replace(/^(.*\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?) (\d{2}(?::?\d{2})?)$/, '$1+$2');
  const m = BEFORE_RE.exec(value);
  if (!m) return { ok: false };
  const [, , month, day, hour, minute, second] = m;
  const within = (v: string | undefined, min: number, max: number) => v === undefined || (Number(v) >= min && Number(v) <= max);
  if (!within(month, 1, 12) || !within(day, 1, 31) || !within(hour, 0, 23) || !within(minute, 0, 59) || !within(second, 0, 59)) {
    return { ok: false };
  }
  return { ok: true, value };
}

/* ------------------------------------------------------------------ */
/*  Operations (one per route) — the list the spec and the page share   */
/* ------------------------------------------------------------------ */

export interface ApiOperation {
  /** OpenAPI operationId, e.g. listCalls / getCall. */
  id: string;
  method: 'GET';
  /** Express-style path, e.g. /calls/:id */
  path: string;
  resource: ApiResourceName;
  scope: string;
  description: string;
  hasId: boolean;
  /** Documented response status codes, ascending. */
  statuses: string[];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const singular = (name: string) => name.slice(0, -1);

export function listOperations(): ApiOperation[] {
  return RESOURCES.flatMap((r) => [
    {
      id: `list${cap(r.name)}`,
      method: 'GET' as const,
      path: `/${r.name}`,
      resource: r.name,
      scope: r.scope,
      description: `List ${r.name}, newest first (cursor-paginated).`,
      hasId: false,
      statuses: ['200', '400', '401', '403', '429', '500'],
    },
    {
      id: `get${cap(singular(r.name))}`,
      method: 'GET' as const,
      path: `/${r.name}/:id`,
      resource: r.name,
      scope: r.scope,
      description: `Fetch a single ${singular(r.name)} by ID.`,
      hasId: true,
      statuses: ['200', '400', '401', '403', '404', '429', '500'],
    },
  ]);
}

/* ------------------------------------------------------------------ */
/*  OpenAPI 3.1                                                         */
/* ------------------------------------------------------------------ */

export interface OpenApiOperation {
  operationId: string;
  summary: string;
  description: string;
  tags: string[];
  parameters: { $ref: string }[];
  security: Record<string, string[]>[];
  'x-required-scope': string;
  'x-codeSamples': { lang: string; label: string; source: string }[];
  responses: Record<string, unknown>;
}

export interface OpenApiSpec {
  openapi: string;
  info: {
    title: string;
    summary: string;
    version: string;
    description: string;
    contact: { name: string; url: string };
  };
  servers: { url: string; description: string; variables?: Record<string, { default: string; description: string }> }[];
  tags: { name: string; description: string }[];
  externalDocs: { description: string; url: string };
  security: Record<string, string[]>[];
  paths: Record<string, Record<string, OpenApiOperation>>;
  webhooks: Record<string, unknown>;
  components: {
    securitySchemes: Record<string, unknown>;
    parameters: Record<string, unknown>;
    headers: Record<string, unknown>;
    responses: Record<string, unknown>;
    schemas: Record<string, unknown>;
  };
}

const EXAMPLE_ID = '3f2b8c1e-7a4d-4e0b-9c5a-1d2e3f4a5b6c';
const EXAMPLE_USER = '9a1c5e72-2b3d-4f60-8a7e-6c5d4b3a2f10';
const EXAMPLE_CUSTOMER = 'c7d6e5f4-a3b2-4c1d-9e8f-0a1b2c3d4e5f';
const EXAMPLE_TS = '2026-10-09T14:32:07.512+00:00';

export const SCHEMA_EXAMPLES: Record<ResourceDef['schema'], Record<string, unknown>> = {
  Call: {
    id: EXAMPLE_ID,
    user_id: EXAMPLE_USER,
    external_id: 'call_01HV3K8Q2M',
    caller_phone: '+15551234567',
    caller_name: 'Jordan Lee',
    call_datetime: EXAMPLE_TS,
    duration_seconds: 187,
    summary: 'Homeowner reported an AC failure and asked for a morning appointment tomorrow.',
    transcript: 'Caller: Hi, my AC stopped working this morning.\nAgent: I’m sorry to hear that. Can I get your address?',
    recording_url: 'https://example.com/recordings/call_01HV3K8Q2M.mp3',
    is_emergency: false,
    sentiment: 'neutral',
    call_score: 82,
    lead_score: 64,
    intent: 'ac_repair',
    booking_outcome: 'booked',
    score_status: 'scored',
    scored_at: EXAMPLE_TS,
    score_rubric_version: 1,
    status: 'new_lead',
    tags: ['hvac', 'repair'],
    customer_id: EXAMPLE_CUSTOMER,
    created_at: EXAMPLE_TS,
  },
  Lead: {
    id: EXAMPLE_ID,
    user_id: EXAMPLE_USER,
    call_id: '5e4d3c2b-1a09-4f8e-b7d6-c5b4a3928170',
    name: 'Jordan Lee',
    phone: '+15551234567',
    email: 'jordan.lee@example.com',
    service_interested: 'AC repair',
    notes: 'Prefers a morning window.',
    stage: 'new',
    tags: ['hvac'],
    customer_id: EXAMPLE_CUSTOMER,
    custom_data: { property_type: 'Rental' },
    created_at: EXAMPLE_TS,
  },
  Job: {
    id: EXAMPLE_ID,
    user_id: EXAMPLE_USER,
    lead_id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f',
    call_id: '5e4d3c2b-1a09-4f8e-b7d6-c5b4a3928170',
    customer_id: EXAMPLE_CUSTOMER,
    customer_name: 'Jordan Lee',
    service_type: 'HVAC diagnostic',
    address: '742 Evergreen Terrace, Springfield',
    scheduled_datetime: '2026-10-10T09:00:00+00:00',
    assigned_technician_id: '8b7a6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d',
    job_status: 'scheduled',
    invoice_amount: 189,
    invoice_status: 'not_sent',
    notes: null,
    completed_at: null,
    custom_status_id: null,
    custom_data: { permit_no: 'B-10442' },
    created_at: EXAMPLE_TS,
  },
};

function schemaFor(resource: ResourceDef): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const field of resource.fields) {
    const prop: Record<string, unknown> = {
      type: field.nullable ? [field.type, 'null'] : field.type,
      description: field.description,
    };
    if (field.format) prop.format = field.format;
    if (field.type === 'array') prop.items = { type: 'string' };
    properties[field.name] = prop;
    if (!field.nullable) required.push(field.name);
  }
  return {
    type: 'object',
    description: `${resource.description} Additional fields may be present and can be added over time.`,
    required,
    properties,
    additionalProperties: true,
    examples: [SCHEMA_EXAMPLES[resource.schema]],
  };
}

/**
 * Builds the OpenAPI 3.1 document. Pass a concrete `baseUrl` for a ready-to-use
 * server entry; omit it for a `{projectRef}` server variable.
 */
export function buildOpenApiSpec(baseUrl?: string): OpenApiSpec {
  const curlBase = baseUrl ?? 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/api-v1';

  const paths: OpenApiSpec['paths'] = {};
  for (const op of listOperations()) {
    const resource = RESOURCES.find((r) => r.name === op.resource) as ResourceDef;
    const responses: Record<string, unknown> = {
      '200': {
        description: op.hasId ? `The ${singular(resource.name)}.` : `A page of ${resource.name}, newest first.`,
        headers: {
          'X-Request-Id': { $ref: '#/components/headers/XRequestId' },
          'X-RateLimit-Limit': { $ref: '#/components/headers/XRateLimitLimit' },
          'X-Vireek-Mode': { $ref: '#/components/headers/XVireekMode' },
          'X-Vireek-Api-Version': { $ref: '#/components/headers/XVireekApiVersion' },
          Deprecation: { $ref: '#/components/headers/Deprecation' },
          Sunset: { $ref: '#/components/headers/Sunset' },
        },
        content: {
          'application/json': {
            schema: op.hasId
              ? { type: 'object', required: ['data'], properties: { data: { $ref: `#/components/schemas/${resource.schema}` } } }
              : { $ref: `#/components/schemas/${resource.schema}List` },
          },
        },
      },
    };
    for (const code of op.statuses) if (code !== '200') responses[code] = { $ref: `#/components/responses/${code}` };

    const url = op.hasId ? `${curlBase}/${resource.name}/${EXAMPLE_ID}` : `${curlBase}/${resource.name}?limit=${DEFAULT_LIMIT}`;
    paths[toOpenApiPath(op.path)] = {
      get: {
        operationId: op.id,
        summary: op.description,
        description: `${op.description} ${resource.description} Requires the \`${op.scope}\` scope.`,
        tags: [resource.tag],
        parameters: op.hasId
          ? [{ $ref: '#/components/parameters/id' }]
          : [
              { $ref: '#/components/parameters/limit' },
              { $ref: '#/components/parameters/before' },
              ...(RESOURCE_FILTERS[resource.name] ?? []).map((n) => ({ $ref: `#/components/parameters/filter_${n}` })),
              { $ref: '#/components/parameters/fields' },
            ],
        security: [{ bearerAuth: [op.scope] }],
        'x-required-scope': op.scope,
        'x-codeSamples': buildCodeSamples(url).map(({ lang, label, source }) => ({ lang, label, source })),
        responses,
      },
    };
  }

  const schemas: Record<string, unknown> = {
    Error: {
      type: 'object',
      required: ['error', 'code', 'doc_url', 'request_id'],
      properties: {
        error: { type: 'string', description: 'Human-readable error message.' },
        code: { type: 'string', enum: ERROR_CATALOG.map((e) => e.code), description: 'Stable, machine-readable error code. Branch on this, not on the message.' },
        doc_url: { type: 'string', format: 'uri', description: 'Link to the cause and fix for this code.' },
        request_id: { type: 'string', format: 'uuid', description: 'Same value as the X-Request-Id response header. Quote it when contacting support.' },
      },
      examples: [errorBody('invalid_api_key', 'Invalid or revoked API key', EXAMPLE_ID)],
    },
  };
  schemas.WebhookEnvelope = {
    type: 'object',
    required: ['id', 'event', 'created_at', 'data'],
    properties: {
      id: { type: 'string', format: 'uuid', description: 'Delivery id (same value as the X-Vireek-Delivery-Id header).' },
      event: { type: 'string', enum: WEBHOOK_EVENTS.map((w) => w.event), description: 'Event type.' },
      created_at: { type: 'string', format: 'date-time', description: 'When the delivery was created.' },
      data: { type: 'object', description: 'The full database row the event is about.', additionalProperties: true },
    },
  };
  for (const resource of RESOURCES) {
    schemas[resource.schema] = schemaFor(resource);
    schemas[`${resource.schema}List`] = {
      type: 'object',
      required: ['data', 'has_more', 'next_before'],
      properties: {
        data: { type: 'array', items: { $ref: `#/components/schemas/${resource.schema}` } },
        has_more: { type: 'boolean', description: 'True when another page may exist.' },
        next_before: {
          type: ['string', 'null'],
          format: 'date-time',
          description: 'Pass as `before` to fetch the next page. Null when the page is empty.',
        },
      },
    };
  }

  const responses: Record<string, unknown> = {};
  for (const [code, description] of Object.entries(ERROR_RESPONSES)) {
    responses[code] = {
      description,
      headers: {
        'X-Request-Id': { $ref: '#/components/headers/XRequestId' },
        ...(code === '429' ? { 'Retry-After': { $ref: '#/components/headers/RetryAfter' } } : {}),
      },
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Vireek API',
      summary: 'Read-only REST API for your Vireek calls, leads and jobs.',
      version: API_VERSION,
      description: [
        'Read-only access to your Vireek calls, leads and jobs.',
        '',
        '**Authentication** — send a scoped API key as `Authorization: Bearer vrk_live_…`. Create, rotate and revoke keys under Settings → API Keys. Every request is logged per key.',
        '',
        `**Rate limit** — ${RATE_LIMIT_PER_MINUTE} requests per minute per key. Exceeding it returns \`429\` with a \`Retry-After\` header.`,
        '',
        `**Pagination** — list endpoints return newest first as \`{ data, has_more, next_before }\`. Pass \`next_before\` back as \`before\` for the next page (\`limit\`: 1–${MAX_LIMIT}, default ${DEFAULT_LIMIT}).`,
        '',
        'Only `GET` is supported; other methods return `405`.',
        '',
        '**Errors** — every error is `{ error, code, doc_url, request_id }`. Branch on `code`; every response carries an `X-Request-Id` header.',
        '',
        '**Stability** — the three resources above are stable. Webhook events marked `x-stability: beta` may change their payload.',
        '',
        '**Test mode** — keys starting `vrk_test_` return deterministic synthetic data (`livemode: false`) and never touch your account. Use them to build and test; switch to a `vrk_live_` key for real data. Keys can also be restricted to an IP allowlist.',
      ].join('\n'),
      contact: { name: 'Vireek Developers', url: 'https://vireek.com/developers/api-reference' },
    },
    servers: baseUrl
      ? [{ url: baseUrl, description: 'Vireek API' }]
      : [
          {
            url: TEMPLATE_SERVER_URL,
            description: 'Your Vireek project',
            variables: { projectRef: { default: 'your-project-ref', description: 'Supabase project reference of your Vireek deployment.' } },
          },
        ],
    tags: [...RESOURCES.map((r) => ({ name: r.tag, description: r.description })), { name: 'Webhooks', description: 'Events Vireek POSTs to your endpoints. Verify the signature before trusting a payload.' }],
    externalDocs: { description: 'Guides & webhooks', url: 'https://vireek.com/docs' },
    security: [{ bearerAuth: [] }],
    paths,
    webhooks: webhooksSpec(),
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'vrk_live_…',
          description: 'API key, sent as `Authorization: Bearer vrk_live_…`. Scopes are enforced per endpoint (see `x-required-scope`).',
        },
      },
      parameters: {
        id: { name: 'id', in: 'path', required: true, description: 'Record ID (UUID).', schema: { type: 'string', format: 'uuid' } },
        ...Object.fromEntries(
          Object.entries(FILTER_PARAMS).map(([name, def]) => [
            `filter_${name}`,
            {
              name,
              in: 'query',
              required: false,
              description: `${def.description} ${ENTITLEMENT_NOTE}`,
              schema: def.kind === 'boolean' ? { type: 'boolean' } : def.kind === 'uuid' ? { type: 'string', format: 'uuid' } : { type: 'string', minLength: 1, maxLength: 64 },
            },
          ]),
        ),
        fields: { name: 'fields', in: 'query', required: false, description: FIELDS_PARAM_DESCRIPTION, schema: { type: 'string' } },
        limit: {
          name: 'limit',
          in: 'query',
          required: false,
          description: LIST_PARAMETERS[0].description,
          schema: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT },
        },
        before: {
          name: 'before',
          in: 'query',
          required: false,
          description: LIST_PARAMETERS[1].description,
          schema: { type: 'string', format: 'date-time' },
        },
      },
      headers: {
        RetryAfter: { description: 'Seconds to wait before retrying.', schema: { type: 'integer', examples: [60] } },
        XRequestId: { description: 'Unique id of this request. Quote it when contacting support.', schema: { type: 'string', format: 'uuid' } },
        XVireekMode: { description: 'live or test — which data this key reads. Test keys return synthetic data only.', schema: { type: 'string', enum: ['live', 'test'] } },
        XVireekApiVersion: { description: 'Version of this API contract.', schema: { type: 'string', examples: [API_VERSION] } },
        Deprecation: { description: 'Present only when the resource is deprecated (RFC 9745): `@<unix time>` it was deprecated.', schema: { type: 'string' } },
        Sunset: { description: 'Present only when a removal date is set (RFC 8594): HTTP-date after which the resource may be removed.', schema: { type: 'string' } },
        XRateLimitLimit: { description: 'Requests allowed per minute for this key.', schema: { type: 'integer', examples: [RATE_LIMIT_PER_MINUTE] } },
      },
      responses,
      schemas,
    },
  };
}

/** Exact bytes written to public/openapi.json. */
export function serializeSpec(spec: OpenApiSpec): string {
  return `${JSON.stringify(spec, null, 2)}\n`;
}

/* ------------------------------------------------------------------ */
/*  Validation (used by tests AND the CI check script)                  */
/* ------------------------------------------------------------------ */

function walk(node: unknown, visit: (key: string, value: unknown, path: string) => void, path = ''): void {
  if (Array.isArray(node)) node.forEach((n, i) => walk(n, visit, `${path}/${i}`));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      visit(k, v, `${path}/${k}`);
      walk(v, visit, `${path}/${k}`);
    }
  }
}

function resolvePointer(doc: unknown, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  return ref
    .slice(2)
    .split('/')
    .reduce<unknown>((acc, part) => (acc as Record<string, unknown> | undefined)?.[part], doc);
}

/** Structural checks for what this generator emits. Returns human-readable problems ([] = valid). */
export function validateSpec(spec: OpenApiSpec): string[] {
  const problems: string[] = [];
  if (!/^3\.1\.\d+$/.test(spec.openapi)) problems.push(`openapi must be 3.1.x, got "${spec.openapi}"`);
  if (!spec.servers?.length) problems.push('servers must not be empty');

  walk(spec, (key, value, path) => {
    if (key === 'nullable') problems.push(`${path}: "nullable" is OpenAPI 3.0 — use a type array like ["string","null"]`);
    if (key === '$ref' && typeof value === 'string' && resolvePointer(spec, value) === undefined) problems.push(`${path}: unresolved $ref ${value}`);
  });

  const operationIds = new Set<string>();
  for (const [path, methods] of Object.entries(spec.paths)) {
    const placeholders = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    for (const [method, op] of Object.entries(methods)) {
      const where = `${method.toUpperCase()} ${path}`;
      if (operationIds.has(op.operationId)) problems.push(`${where}: duplicate operationId ${op.operationId}`);
      operationIds.add(op.operationId);
      if (!op.responses['200']) problems.push(`${where}: missing 200 response`);
      if (!op.responses['401']) problems.push(`${where}: missing 401 response`);
      if (op.security?.[0]?.bearerAuth?.[0] !== op['x-required-scope']) problems.push(`${where}: security scope and x-required-scope differ`);
      const declared = op.parameters
        .map((p) => resolvePointer(spec, p.$ref) as { name: string; in: string } | undefined)
        .filter((p): p is { name: string; in: string } => !!p && p.in === 'path')
        .map((p) => p.name);
      for (const name of placeholders) if (!declared.includes(name)) problems.push(`${where}: path parameter {${name}} is not declared`);
    }
  }

  for (const [name, schema] of Object.entries(spec.components.schemas)) {
    const s = schema as { required?: string[]; properties?: Record<string, unknown> };
    for (const req of s.required ?? []) if (!s.properties || !(req in s.properties)) problems.push(`schema ${name}: required "${req}" is not a declared property`);
  }
  return problems;
}

/**
 * Static guard over supabase/functions/api-v1/index.ts: routing, limits and
 * methods must come from this file, so the function cannot grow a route or
 * rule the spec does not describe. Returns problems ([] = ok).
 */
export function checkEdgeFunctionSource(source: string): string[] {
  const problems: string[] = [];
  const need = (re: RegExp, msg: string) => {
    if (!re.test(source)) problems.push(msg);
  };
  const forbid = (re: RegExp, msg: string) => {
    if (re.test(source)) problems.push(msg);
  };
  need(/from\s+["']\.\/contract\.ts["']/, 'index.ts must import from "./contract.ts"');
  need(/\bresolveRoute\(/, 'index.ts must route with resolveRoute() from contract.ts');
  need(/\bparseLimit\(/, 'index.ts must read `limit` with parseLimit() from contract.ts');
  need(/\bparseBefore\(/, 'index.ts must read `before` with parseBefore() from contract.ts');
  need(/\bisUuid\(/, 'index.ts must validate ids with isUuid() from contract.ts');
  need(/\bRATE_LIMIT_PER_MINUTE\b/, 'index.ts must use RATE_LIMIT_PER_MINUTE from contract.ts');
  need(/\bipAllowed\(/, 'index.ts must enforce the key IP allowlist with ipAllowed() from contract.ts');
  need(/\bsandboxResponse\(/, 'index.ts must serve test keys from sandboxResponse() (contract.ts), never from the real tables');
  need(/\bdeprecationHeaders\(/, 'index.ts must send deprecation headers from contract.ts');
  need(/\bapiDeprecationList\(\s*DEPRECATION_REGISTRY\s*\)/, 'index.ts must pass the lifecycle registry to deprecationHeaders() (apiDeprecationList(DEPRECATION_REGISTRY))');
  forbid(/x-forwarded-for/i, 'index.ts must not trust X-Forwarded-For for the allowlist (clients can forge it) — use clientIp()');
  need(/\berrorBody\(/, 'index.ts must build error bodies with errorBody() from contract.ts');
  forbid(/\bjson\(\s*\{\s*error\s*:/, 'index.ts returns a raw { error } body — use fail(ctx, code, message) so the response carries a catalog code');
  forbid(/\bTABLE_BY_RESOURCE\b/, 'index.ts still defines its own route table (TABLE_BY_RESOURCE) — move it to contract.ts');
  forbid(/\bconst\s+RATE_LIMIT_PER_MINUTE\s*=/, 'index.ts redefines RATE_LIMIT_PER_MINUTE — import it from contract.ts');
  forbid(/\.split\(\s*["']\/["']\s*\)/, 'index.ts splits the path itself — routing belongs in resolveRoute() (contract.ts)');
  forbid(/Math\.max\(\s*Number\(/, 'index.ts clamps `limit` itself — use parseLimit() (contract.ts)');
  for (const m of source.matchAll(/req\.method\s*[!=]==?\s*["'](\w+)["']/g)) {
    if (m[1] !== 'GET' && m[1] !== 'OPTIONS') problems.push(`index.ts handles method ${m[1]}, which the OpenAPI spec does not document`);
  }
  return problems;
}
/* ------------------------------------------------------------------ */
/*  Code samples (cURL / JavaScript / Python / Go)                      */
/*  Executed against a contract-derived mock server in CI:              */
/*  node scripts/run-samples.mjs                                        */
/* ------------------------------------------------------------------ */

export type SampleLang = 'curl' | 'javascript' | 'python' | 'go';
export interface CodeSample {
  lang: 'Shell' | 'JavaScript' | 'Python' | 'Go';
  id: SampleLang;
  label: string;
  source: string;
}

/** Every sample reads the key from VIREEK_API_KEY — never paste a key into source code. */
export function buildCodeSamples(url: string): CodeSample[] {
  const [base, query = ''] = url.split('?');
  const params = query
    ? query.split('&').map((p) => p.split('=') as [string, string])
    : [];
  const pyParams = params.length ? `\n    params={${params.map(([k, v]) => `"${k}": ${/^\d+$/.test(v) ? v : `"${v}"`}`).join(', ')}},` : '';
  return [
    {
      id: 'curl',
      lang: 'Shell',
      label: 'cURL',
      source: `curl -sS "${url}" \\\n  -H "Authorization: Bearer $VIREEK_API_KEY"`,
    },
    {
      id: 'javascript',
      lang: 'JavaScript',
      label: 'JavaScript',
      source: [
        `const res = await fetch("${url}", {`,
        '  headers: { Authorization: `Bearer ${process.env.VIREEK_API_KEY}` },',
        '});',
        'if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);',
        'console.log(JSON.stringify(await res.json(), null, 2));',
      ].join('\n'),
    },
    {
      id: 'python',
      lang: 'Python',
      label: 'Python',
      source: [
        'import json',
        'import os',
        '',
        'import requests',
        '',
        'res = requests.get(',
        `    "${base}",${pyParams}`,
        '    headers={"Authorization": f"Bearer {os.environ[\'VIREEK_API_KEY\']}"},',
        '    timeout=30,',
        ')',
        'res.raise_for_status()',
        'print(json.dumps(res.json(), indent=2))',
      ].join('\n'),
    },
    {
      id: 'go',
      lang: 'Go',
      label: 'Go',
      source: [
        'package main',
        '',
        'import (',
        '\t"fmt"',
        '\t"io"',
        '\t"log"',
        '\t"net/http"',
        '\t"os"',
        ')',
        '',
        'func main() {',
        `\treq, err := http.NewRequest("GET", "${url}", nil)`,
        '\tif err != nil {',
        '\t\tlog.Fatal(err)',
        '\t}',
        '\treq.Header.Set("Authorization", "Bearer "+os.Getenv("VIREEK_API_KEY"))',
        '\tres, err := http.DefaultClient.Do(req)',
        '\tif err != nil {',
        '\t\tlog.Fatal(err)',
        '\t}',
        '\tdefer res.Body.Close()',
        '\tbody, err := io.ReadAll(res.Body)',
        '\tif err != nil {',
        '\t\tlog.Fatal(err)',
        '\t}',
        '\tif res.StatusCode != http.StatusOK {',
        '\t\tlog.Fatalf("%d: %s", res.StatusCode, body)',
        '\t}',
        '\tfmt.Println(string(body))',
        '}',
      ].join('\n'),
    },
  ];
}

/* ------------------------------------------------------------------ */
/*  Webhooks (outgoing events) — catalog, samples, delivery behaviour    */
/*  Source of truth for the docs page and the OpenAPI `webhooks` block.  */
/*  Behaviour below mirrors supabase/functions/event-bus-dispatch.       */
/* ------------------------------------------------------------------ */

export const WEBHOOK_SIGNATURE_HEADER = 'X-Vireek-Signature';
export const WEBHOOK_DELIVERY_HEADER = 'X-Vireek-Delivery-Id';

export const WEBHOOK_DELIVERY_POLICY = {
  timeoutSeconds: 10,
  maxAttempts: 2,
  retryOn: 'network errors, timeouts and HTTP 5xx responses',
  noRetryOn: 'HTTP 4xx responses (treated as a permanent failure)',
  backoff: 'none — the second attempt is sent immediately',
  success: 'any 2xx response',
} as const;

export type Stability = 'stable' | 'beta';

export interface WebhookEventDef {
  event: string;
  stability: Stability;
  description: string;
  /** API resource whose record is sent as `data`; null = row schema not published yet. */
  schema: ResourceDef['schema'] | null;
  /** Source table, shown so integrators know what `data` contains. */
  table: string;
}

export const WEBHOOK_EVENTS: WebhookEventDef[] = [
  { event: 'call.created', stability: 'stable', description: 'A call record was saved.', schema: 'Call', table: 'calls' },
  { event: 'call.emergency', stability: 'beta', description: 'A call flagged as an emergency was saved.', schema: 'Call', table: 'calls' },
  { event: 'lead.created', stability: 'stable', description: 'A lead was captured.', schema: 'Lead', table: 'leads' },
  { event: 'job.created', stability: 'stable', description: 'A job was booked.', schema: 'Job', table: 'jobs' },
  { event: 'job.completed', stability: 'beta', description: 'A job moved to the completed status.', schema: 'Job', table: 'jobs' },
  { event: 'quote.sent', stability: 'beta', description: 'A quote was sent to the customer.', schema: null, table: 'quotes' },
  { event: 'quote.accepted', stability: 'beta', description: 'A customer accepted a quote.', schema: null, table: 'quotes' },
  { event: 'review.completed', stability: 'beta', description: 'A review request was completed.', schema: null, table: 'review_requests' },
  { event: 'automation.installed', stability: 'beta', description: 'An automation was installed from the marketplace.', schema: null, table: 'automation_installs' },
];

/** The exact envelope event-bus-dispatch POSTs. `data` is the full database row. */
export function webhookSample(def: WebhookEventDef): Record<string, unknown> {
  return {
    id: '6b1f0c52-8d3e-4a7b-9f21-0e5d4c3b2a19',
    event: def.event,
    created_at: EXAMPLE_TS,
    data: def.schema ? SCHEMA_EXAMPLES[def.schema] : { id: EXAMPLE_ID, user_id: EXAMPLE_USER, created_at: EXAMPLE_TS },
  };
}

/** Signature = lowercase hex HMAC-SHA256 of the raw request body, keyed with the endpoint's whsec_ secret. */
export const WEBHOOK_VERIFY_SAMPLES: { id: Exclude<SampleLang, 'curl'>; label: string; source: string }[] = [
  {
    id: 'javascript',
    label: 'JavaScript',
    source: [
      'import crypto from "node:crypto";',
      '',
      '// rawBody: the exact bytes you received. Never re-serialize parsed JSON.',
      'export function verifyVireekSignature(rawBody, signatureHeader, signingSecret) {',
      '  const expected = crypto.createHmac("sha256", signingSecret).update(rawBody).digest("hex");',
      '  const a = Buffer.from(expected);',
      '  const b = Buffer.from(signatureHeader ?? "");',
      '  return a.length === b.length && crypto.timingSafeEqual(a, b);',
      '}',
    ].join('\n'),
  },
  {
    id: 'python',
    label: 'Python',
    source: [
      'import hashlib',
      'import hmac',
      '',
      '',
      'def verify_vireek_signature(raw_body: bytes, signature_header: str, signing_secret: str) -> bool:',
      '    # raw_body: the exact bytes you received. Never re-serialize parsed JSON.',
      '    expected = hmac.new(signing_secret.encode(), raw_body, hashlib.sha256).hexdigest()',
      '    return hmac.compare_digest(expected, signature_header or "")',
    ].join('\n'),
  },
  {
    id: 'go',
    label: 'Go',
    source: [
      'package main',
      '',
      'import (',
      '\t"crypto/hmac"',
      '\t"crypto/sha256"',
      '\t"encoding/hex"',
      ')',
      '',
      '// rawBody: the exact bytes you received. Never re-marshal parsed JSON.',
      'func VerifyVireekSignature(rawBody []byte, signatureHeader, signingSecret string) bool {',
      '\tmac := hmac.New(sha256.New, []byte(signingSecret))',
      '\tmac.Write(rawBody)',
      '\texpected := hex.EncodeToString(mac.Sum(nil))',
      '\treturn hmac.Equal([]byte(expected), []byte(signatureHeader))',
      '}',
    ].join('\n'),
  },
];

function webhooksSpec(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const def of WEBHOOK_EVENTS) {
    out[def.event] = {
      post: {
        operationId: `webhook_${def.event.replace('.', '_')}`,
        summary: def.description,
        description: `${def.description} \`data\` is the full \`${def.table}\` row.${def.schema ? '' : ' The row schema for this event is not published yet.'}${def.stability === 'beta' ? ' **Beta** — the payload may change.' : ''}`,
        tags: ['Webhooks'],
        'x-stability': def.stability,
        parameters: [
          { name: WEBHOOK_SIGNATURE_HEADER, in: 'header', required: true, description: 'Lowercase hex HMAC-SHA256 of the raw request body, keyed with the endpoint signing secret (whsec_…).', schema: { type: 'string' } },
          { name: WEBHOOK_DELIVERY_HEADER, in: 'header', required: true, description: 'Unique delivery id. Identical across automatic retries — use it to de-duplicate.', schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                allOf: [
                  { $ref: '#/components/schemas/WebhookEnvelope' },
                  { type: 'object', properties: { event: { const: def.event }, ...(def.schema ? { data: { $ref: `#/components/schemas/${def.schema}` } } : {}) } },
                ],
              },
              examples: { default: { value: webhookSample(def) } },
            },
          },
        },
        responses: { '2XX': { description: 'Acknowledge with any 2xx status. Non-2xx responses are treated as failures.' } },
      },
    };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Key modes, IP allowlist, sandbox data, deprecation headers          */
/* ------------------------------------------------------------------ */

export const API_VERSION_HEADER = 'X-Vireek-Api-Version';
export const MODE_HEADER = 'X-Vireek-Mode';
export const KEY_MODES = ['live', 'test'] as const;
export type KeyMode = (typeof KEY_MODES)[number];
export const MAX_ALLOWLIST_ENTRIES = 20;

/** `vrk_test_…` → test, anything else → live. Display/UX only; the database `mode` column is authoritative. */
export function keyModeOfPrefix(key: string): KeyMode {
  return key.startsWith('vrk_test_') ? 'test' : 'live';
}

/* ---- IP parsing / allowlist (IPv4, IPv6, CIDR; no dependencies) ---- */

interface ParsedIp {
  v: 4 | 6;
  n: bigint;
}

function parseV4(s: string): bigint | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  let n = 0n;
  for (let i = 1; i <= 4; i++) {
    const part = m[i];
    if (part.length > 1 && part.startsWith('0')) return null;
    const v = Number(part);
    if (v > 255) return null;
    n = (n << 8n) | BigInt(v);
  }
  return n;
}

function parseV6(input: string): bigint | null {
  let s = input;
  if (s.includes('%') || !s.includes(':')) return null;
  if (s.includes('.')) {
    const cut = s.lastIndexOf(':');
    const v4 = parseV4(s.slice(cut + 1));
    if (v4 === null) return null;
    s = `${s.slice(0, cut + 1)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const groups = (p: string) => (p === '' ? [] : p.split(':'));
  const head = groups(halves[0]);
  const tail = halves.length === 2 ? groups(halves[1]) : [];
  if (halves.length === 1 ? head.length !== 8 : head.length + tail.length > 7) return null;
  const all = [...head, ...Array<string>(halves.length === 2 ? 8 - head.length - tail.length : 0).fill('0'), ...tail];
  let n = 0n;
  for (const g of all) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    n = (n << 16n) | BigInt(`0x${g}`);
  }
  return n;
}

/** IPv4-mapped IPv6 (::ffff:a.b.c.d) is normalised to IPv4 so one rule matches both spellings. */
export function parseIp(raw: string): ParsedIp | null {
  const s = raw.trim();
  const v4 = parseV4(s);
  if (v4 !== null) return { v: 4, n: v4 };
  const v6 = parseV6(s);
  if (v6 === null) return null;
  return v6 >> 32n === 0xffffn ? { v: 4, n: v6 & 0xffffffffn } : { v: 6, n: v6 };
}

export function parseIpRule(raw: string): { v: 4 | 6; n: bigint; bits: number } | null {
  const [addr, len, extra] = raw.trim().split('/');
  if (extra !== undefined) return null;
  const ip = parseIp(addr);
  if (!ip) return null;
  const mapped = ip.v === 4 && addr.includes(':'); // ::ffff:a.b.c.d/N — N counts the 96 leading bits too
  const max = mapped ? 128 : ip.v === 4 ? 32 : 128;
  if (len === undefined) return { ...ip, bits: ip.v === 4 ? 32 : 128 };
  if (!/^\d{1,3}$/.test(len)) return null;
  const bits = Number(len);
  // /0 would allow every address — an empty allowlist already means "any IP".
  if (bits < 1 || bits > max) return null;
  if (mapped) return bits < 97 ? null : { ...ip, bits: bits - 96 };
  return { ...ip, bits };
}

/** Empty list = any address. Non-empty + unknown caller address = denied (fail closed). */
export function ipAllowed(ip: string | null, rules: readonly string[]): boolean {
  if (rules.length === 0) return true;
  const caller = ip ? parseIp(ip) : null;
  if (!caller) return false;
  return rules.some((raw) => {
    const rule = parseIpRule(raw);
    if (!rule || rule.v !== caller.v) return false;
    const shift = BigInt((caller.v === 4 ? 32 : 128) - rule.bits);
    return caller.n >> shift === rule.n >> shift;
  });
}

/** Caller address as the platform reports it. X-Forwarded-For is deliberately NOT used: clients can forge it. */
export function clientIp(headers: { get(name: string): string | null }): string | null {
  for (const name of ['cf-connecting-ip', 'x-real-ip']) {
    const raw = headers.get(name)?.trim();
    const ip = raw ? parseIp(raw) : null;
    if (ip && raw) return raw;
  }
  return null;
}

/** Parses the allowlist text box (comma / space / newline separated). */
export function parseAllowlistInput(text: string): { ok: true; list: string[] } | { ok: false; error: string } {
  const entries = text.split(/[\s,]+/).filter(Boolean);
  if (entries.length > MAX_ALLOWLIST_ENTRIES) return { ok: false, error: `At most ${MAX_ALLOWLIST_ENTRIES} entries.` };
  for (const e of entries) {
    if (!parseIpRule(e)) return { ok: false, error: `"${e}" is not a valid IP address or CIDR range (e.g. 203.0.113.7 or 203.0.113.0/24).` };
  }
  return { ok: true, list: [...new Set(entries)] };
}

/* ---- Sandbox (test-mode) data: deterministic, synthetic, never touches real tables ---- */

export const SANDBOX_RECORD_COUNT = 30;
const SANDBOX_USER = '00000000-0000-4000-8000-000000000000';
const SANDBOX_BASE_MS = Date.UTC(2026, 9, 1, 12, 0, 0);
const SANDBOX_CODE: Record<ApiResourceName, number> = { calls: 1, leads: 2, jobs: 3 };

export function sandboxId(resource: ApiResourceName, index: number): string {
  return `00000000-0000-4${SANDBOX_CODE[resource]}00-8000-${index.toString(16).padStart(12, '0')}`;
}

export function sandboxRecords(resource: ApiResourceName): Record<string, unknown>[] {
  const def = resourceByName(resource) as ResourceDef;
  return Array.from({ length: SANDBOX_RECORD_COUNT }, (_, i) => {
    const at = new Date(SANDBOX_BASE_MS - i * 3_600_000).toISOString();
    const n = i + 1;
    const rec: Record<string, unknown> = { ...SCHEMA_EXAMPLES[def.schema], id: sandboxId(resource, i), user_id: SANDBOX_USER, created_at: at, livemode: false };
    if (resource === 'calls') Object.assign(rec, { external_id: `sbx_call_${n}`, caller_name: `Test Caller ${n}`, call_datetime: at, customer_id: null });
    if (resource === 'leads') Object.assign(rec, { name: `Test Lead ${n}`, call_id: null, customer_id: null, email: `test.lead${n}@example.com` });
    if (resource === 'jobs') Object.assign(rec, { customer_name: `Test Customer ${n}`, address: `${n} Sandbox Street, Testville`, lead_id: null, call_id: null, customer_id: null, assigned_technician_id: null });
    return rec;
  });
}

/** Response body for a test-mode request, or null when the id does not exist. `before` is the value parseBefore() returned. */
export function sandboxResponse(resource: ApiResourceName, id: string | null, limit: number, before: string | null): unknown | null {
  const all = sandboxRecords(resource);
  if (id !== null) {
    const found = all.find((r) => r.id === id.toLowerCase());
    return found ? { data: found } : null;
  }
  const cutoff = before ? Date.parse(before) : Number.POSITIVE_INFINITY;
  const data = all.filter((r) => Date.parse(r.created_at as string) < cutoff).slice(0, limit);
  return { data, has_more: data.length === limit, next_before: data.length ? data[data.length - 1].created_at : null };
}

/* ---- Deprecation / sunset (RFC 9745 Deprecation, RFC 8594 Sunset) ---- */

export interface DeprecationRecord {
  /** A resource name, or '*' for the whole API version. A resource-specific entry wins over '*'. */
  resource: string;
  /** ISO date the resource was deprecated (the day customers were told). */
  deprecatedAt: string;
  /** ISO date after which it may be removed. */
  sunsetAt: string;
  /** Migration guide URL (https). Sent as `Link: <url>; rel="deprecation"`; omitted when it is not a plain https URL. */
  link: string;
}

/** A record whose resource is checked against the real resource names. */
export interface Deprecation extends DeprecationRecord {
  resource: ApiResourceName | '*';
}

/**
 * Intentionally empty. This file stays import-free (scripts/openapi.mjs loads it on its own), so the live data is NOT
 * kept here: it comes from the lifecycle registry (supabase/functions/_shared/lifecycle/registry.ts) and index.ts passes
 * it to deprecationHeaders(). checkEdgeFunctionSource() fails if index.ts stops doing that.
 */
export const API_DEPRECATIONS: Deprecation[] = [];

/** Plain https URL only: it is placed inside a header, so no whitespace, quotes, angle brackets or control characters. */
function isHttpsLink(value: string): boolean {
  return value.length <= 2048 && /^https:\/\/[^\s"'<>\\^`{|}\u0000-\u001f\u007f]+$/.test(value);
}

/**
 * Headers for a deprecated resource. Fails safe: a malformed entry (bad date, sunset before deprecation) yields no
 * headers instead of "@NaN" / "Invalid Date", and an unsafe link is dropped while the dates are still sent.
 * `null` (no resolved route) only matches a version-wide '*' entry.
 */
export function deprecationHeaders(resource: string | null, list: readonly DeprecationRecord[] = API_DEPRECATIONS): Record<string, string> {
  const d = (resource === null ? undefined : list.find((x) => x.resource === resource)) ?? list.find((x) => x.resource === '*');
  if (!d) return {};
  const deprecated = Date.parse(d.deprecatedAt);
  const sunset = Date.parse(d.sunsetAt);
  if (!Number.isFinite(deprecated) || !Number.isFinite(sunset) || sunset < deprecated) return {};
  const headers: Record<string, string> = {
    Deprecation: `@${Math.floor(deprecated / 1000)}`,
    Sunset: new Date(sunset).toUTCString(),
  };
  if (isHttpsLink(d.link)) headers.Link = `<${d.link}>; rel="deprecation"`;
  return headers;
}
