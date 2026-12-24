// scripts/staging/lib.mjs
// Configuration checks shared by the staging build and deploy scripts. Fail closed: any doubt is an error.
import { existsSync, readFileSync } from 'node:fs';

export const PRODUCTION_PROJECT_REF = 'tagpfcwwxnmsmjneciqh';
export const PRODUCTION_DOMAIN = 'vireek.com';

export function parseEnvFile(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) out[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}

/** The process environment (CI) wins over staging/.env.local (laptop). */
export function loadStagingEnv(file = 'staging/.env.local', env = process.env) {
  return { ...(existsSync(file) ? parseEnvFile(readFileSync(file, 'utf8')) : {}), ...env };
}

export function hostnameProblem(hostname, env) {
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(hostname ?? '')) {
    return 'STAGING_HOSTNAME must be a lowercase hostname without scheme or path';
  }
  if (hostname === PRODUCTION_DOMAIN || hostname.endsWith(`.${PRODUCTION_DOMAIN}`)) {
    const optedIn = hostname === `staging.${PRODUCTION_DOMAIN}` && env.STAGING_ALLOW_VIREEK_SUBDOMAIN === 'true';
    if (!optedIn) return 'STAGING_HOSTNAME is a production domain (use a separate registrable domain)';
  }
  return null;
}

export function refProblem(ref) {
  if (!/^[a-z0-9]{20}$/.test(ref ?? '')) return 'STAGING_PROJECT_REF must be 20 lowercase letters or digits';
  return ref === PRODUCTION_PROJECT_REF ? 'STAGING_PROJECT_REF is the production project' : null;
}

/** Legacy anon keys are JWTs that name their project; the new sb_publishable_ keys do not. */
export function anonKeyProblem(key, ref) {
  if (!key) return 'STAGING_SUPABASE_ANON_KEY is missing';
  if (key.startsWith('sb_publishable_')) return null;
  try {
    const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
    if (claims.ref !== ref) return 'STAGING_SUPABASE_ANON_KEY belongs to another project';
    if (claims.role !== 'anon') return 'STAGING_SUPABASE_ANON_KEY is not an anon key (never ship a service key)';
    return null;
  } catch {
    return 'STAGING_SUPABASE_ANON_KEY is not a recognised public key';
  }
}

export function accessProblems(env) {
  return [
    /^[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_TEAM_DOMAIN ?? '') ? null : 'ACCESS_TEAM_DOMAIN must be <team>.cloudflareaccess.com',
    /^[a-f0-9]{64}$/.test(env.ACCESS_AUD ?? '') ? null : 'ACCESS_AUD must be the 64 character Application Audience tag',
  ].filter(Boolean);
}

/** Checks the secrets file before it is sent to the staging project. */
export function secretProblems(secrets, hostname) {
  const problems = [];
  const origin = `https://${hostname}`;
  if (secrets.DEPLOY_ENV !== 'staging') problems.push('DEPLOY_ENV=staging is required');
  for (const name of ['SITE_URL', 'APP_URL', 'PUBLIC_APP_URL']) {
    if (secrets[name] !== origin) problems.push(`${name} must be exactly ${origin}`);
  }
  for (const [name, value] of Object.entries(secrets)) {
    if (name.startsWith('SUPABASE_')) problems.push(`${name}: the SUPABASE_ prefix is reserved by Supabase`);
    if (value.includes(PRODUCTION_PROJECT_REF)) problems.push(`${name} contains the production project ref`);
    if (/(^|[^a-z0-9])(sk|rk|pk)_live_/.test(value)) problems.push(`${name} holds a live Stripe key`);
    if (/_ORIGINS?(_PATTERNS)?$/.test(name) && value.includes('*')) problems.push(`${name} may not contain a wildcard`);
    // APNs uses node:http2, which the fetch guard cannot see.
    if (name.startsWith('APNS_')) problems.push(`${name} must not be set on staging`);
  }
  for (const [name, value] of [['QBO_ENVIRONMENT', 'sandbox'], ['GUSTO_ENVIRONMENT', 'sandbox']]) {
    if (secrets[name] !== value) problems.push(`${name}=${value} is required (the code default may be production)`);
  }
  if (secrets.CORS_ALLOW_LOCALHOST === 'true') problems.push('CORS_ALLOW_LOCALHOST must stay off');
  return problems;
}

export function assertNone(problems) {
  const found = problems.filter(Boolean);
  if (found.length === 0) return;
  console.error('Refusing to continue:');
  for (const problem of found) console.error(` - ${problem}`);
  process.exit(2);
}
