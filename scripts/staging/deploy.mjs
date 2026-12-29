// scripts/staging/deploy.mjs
//   config     write wrangler.staging.generated.json (does not deploy)
//   secrets    validate staging/supabase.secrets.env and send it to the staging project
//   functions  deploy every edge function, with the outbound guard, to the staging project
//   dry-run    prepare the guarded copy of the functions without contacting Supabase
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  accessProblems, assertNone, hostnameProblem, loadStagingEnv, parseEnvFile, refProblem, secretProblems,
} from './lib.mjs';

const WORK = '.staging-build';
const GUARD_IMPORT = 'import "../_shared/staging/install.ts";\n';
const env = loadStagingEnv();
const hostname = env.STAGING_HOSTNAME;
const ref = env.STAGING_PROJECT_REF;
const command = process.argv[2];

function supabase(args, cwd = '.') {
  const result = spawnSync('supabase', args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

/** Copy of everything the functions import from, with the guard as the first import of each one. */
function prepareFunctions() {
  rmSync(WORK, { recursive: true, force: true });
  for (const dir of ['supabase/functions', 'supabase/config.toml', 'src', 'scripts', 'docs', 'package.json']) {
    if (existsSync(dir)) cpSync(dir, path.join(WORK, dir), { recursive: true });
  }
  const root = path.join(WORK, 'supabase/functions');
  let count = 0;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const file = path.join(root, entry.name, 'index.ts');
    if (!entry.isDirectory() || entry.name === '_shared' || !existsSync(file)) continue;
    writeFileSync(file, GUARD_IMPORT + readFileSync(file, 'utf8'));
    count += 1;
  }
  console.log(`[staging] guard added to ${count} functions in ${WORK}/`);
  return count;
}

if (command === 'config') {
  assertNone([hostnameProblem(hostname, env), refProblem(ref), ...accessProblems(env)]);
  const production = readFileSync('wrangler.jsonc', 'utf8');
  const config = {
    name: 'vireek-staging',
    main: 'worker/staging.ts',
    compatibility_date: /"compatibility_date":\s*"([0-9-]+)"/.exec(production)[1],
    // No unprotected *.workers.dev or preview address.
    workers_dev: false,
    preview_urls: false,
    routes: [{ pattern: hostname, custom_domain: true }],
    assets: { directory: './dist-staging', binding: 'ASSETS', run_worker_first: true, html_handling: 'none', not_found_handling: 'none' },
    observability: { enabled: true },
    vars: {
      DEPLOY_ENV: 'staging',
      STAGING_HOSTNAME: hostname,
      ENABLED_HOSTS: env.STAGING_ENABLED_HOSTS ?? '',
      STAGING_SUPABASE_HOST: `${ref}.supabase.co`,
      ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN,
      ACCESS_AUD: env.ACCESS_AUD,
    },
  };
  writeFileSync('wrangler.staging.generated.json', `${JSON.stringify(config, null, 2)}\n`);
  console.log('[staging] wrangler.staging.generated.json written.');
} else if (command === 'secrets') {
  const file = 'staging/supabase.secrets.env';
  assertNone([hostnameProblem(hostname, env), refProblem(ref), existsSync(file) ? null : `${file} not found`]);
  assertNone(secretProblems(parseEnvFile(readFileSync(file, 'utf8')), hostname));
  supabase(['secrets', 'set', '--env-file', file, '--project-ref', ref]);
} else if (command === 'functions') {
  assertNone([refProblem(ref)]);
  prepareFunctions();
  supabase(['functions', 'deploy', '--project-ref', ref, '--use-api'], WORK);
} else if (command === 'dry-run') {
  prepareFunctions();
} else {
  console.error('Usage: node scripts/staging/deploy.mjs <config|secrets|functions|dry-run>');
  process.exit(1);
}
