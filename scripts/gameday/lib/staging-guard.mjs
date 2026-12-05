// scripts/gameday/lib/staging-guard.mjs
//
// Single, pure, fail-closed "staging only" guard shared by every game-day script. Nothing in scripts/gameday may
// touch the network or a database before assertStaging() has returned.
//
// A run is allowed only when ALL of these hold:
//   1. --i-am-on-staging is on the command line (a human typed it, it is not inherited from CI env).
//   2. STAGING_PROJECT_REF is set (positive allow-list: we only ever act on THIS project).
//   3. Every target (functions URL, DB URL) resolves to exactly that project ref.
//   4. The staging ref is not listed in PRODUCTION_PROJECT_REFS (comma list, optional but recommended),
//      and no target host is a known production host (PRODUCTION_HOSTS, defaults below).
//   5. Targets use https (functions) / require a Supabase-hosted DB host. localhost is refused: use the real staging.
// Anything else -> refuse. The server side adds its own gate (VOICE_CHAOS_ENABLED=true is read by the edge functions).

export const DEFAULT_PRODUCTION_HOSTS = Object.freeze(['vireek.com', 'www.vireek.com', 'api.vireek.com', 'app.vireek.com']);
const REF_RE = /^[a-z0-9]{8,32}$/; // Supabase refs are 20 lowercase alphanumerics today; kept loose on purpose [VERIFY]

const csv = (v) => String(v ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

/** Extracts the Supabase project ref a URL points at, or null when it is not a recognised Supabase URL. */
export function projectRefOf(urlString) {
  let u;
  try { u = new URL(urlString); } catch { return null; }
  const host = u.hostname.toLowerCase();
  let m = host.match(/^([a-z0-9]+)\.supabase\.(?:co|in)$/); // https://<ref>.supabase.co
  if (m) return { ref: m[1], host, protocol: u.protocol, kind: 'api' };
  m = host.match(/^db\.([a-z0-9]+)\.supabase\.(?:co|in)$/); // postgres://...@db.<ref>.supabase.co
  if (m) return { ref: m[1], host, protocol: u.protocol, kind: 'db' };
  if (/\.pooler\.supabase\.com$/.test(host)) { // postgres://postgres.<ref>:pw@aws-0-<region>.pooler.supabase.com
    const um = decodeURIComponent(u.username || '').match(/^[^.]+\.([a-z0-9]+)$/i);
    if (um) return { ref: um[1].toLowerCase(), host, protocol: u.protocol, kind: 'pooler' };
  }
  return null;
}

/**
 * @param {{argv?: string[], env?: Record<string,string|undefined>, targets?: Record<string,string|undefined>}} input
 *   targets: label -> URL, e.g. { functions: env.STAGING_FUNCTIONS_URL, db: env.STAGING_DB_URL }. Missing/empty labels are skipped.
 * @returns {{ok: boolean, ref: string|null, reasons: string[]}}
 */
export function checkStaging({ argv = [], env = {}, targets = {} } = {}) {
  const reasons = [];
  if (!argv.includes('--i-am-on-staging')) reasons.push('missing --i-am-on-staging flag');

  const ref = String(env.STAGING_PROJECT_REF ?? '').trim().toLowerCase();
  if (!ref) reasons.push('STAGING_PROJECT_REF is not set');
  else if (!REF_RE.test(ref)) reasons.push('STAGING_PROJECT_REF does not look like a Supabase project ref');

  const prodRefs = csv(env.PRODUCTION_PROJECT_REFS);
  if (ref && prodRefs.includes(ref)) reasons.push('STAGING_PROJECT_REF is listed in PRODUCTION_PROJECT_REFS');
  const prodHosts = [...DEFAULT_PRODUCTION_HOSTS, ...csv(env.PRODUCTION_HOSTS)];

  const entries = Object.entries(targets).filter(([, v]) => v !== undefined && String(v).trim() !== '');
  if (entries.length === 0) reasons.push('no target URL given');
  for (const [label, value] of entries) {
    const parsed = projectRefOf(String(value));
    if (!parsed) {
      let h = ''; try { h = new URL(String(value)).hostname.toLowerCase(); } catch { /* not a URL at all */ }
      if (h && prodHosts.some((p) => h === p || h.endsWith(`.${p}`))) reasons.push(`${label}: host ${h} is a production host`);
      reasons.push(`${label}: not a recognised Supabase URL (localhost and custom domains are refused)`); continue;
    }
    if (prodHosts.some((h) => parsed.host === h || parsed.host.endsWith(`.${h}`))) reasons.push(`${label}: host ${parsed.host} is a production host`);
    if (prodRefs.includes(parsed.ref)) reasons.push(`${label}: project ref is a production ref`);
    if (ref && parsed.ref !== ref) reasons.push(`${label}: project ref does not match STAGING_PROJECT_REF`);
    if (parsed.kind === 'api' && parsed.protocol !== 'https:') reasons.push(`${label}: must use https`);
  }
  return { ok: reasons.length === 0, ref: ref || null, reasons };
}

/** CLI wrapper: prints every reason and exits 2. Call it first thing in a script. */
export function assertStaging(input) {
  const r = checkStaging(input);
  if (!r.ok) {
    console.error('Refusing to run: this is a STAGING-ONLY tool.');
    for (const why of r.reasons) console.error(` - ${why}`);
    process.exit(2);
  }
  return r;
}
