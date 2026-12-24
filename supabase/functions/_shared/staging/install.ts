// supabase/functions/_shared/staging/install.ts
// Side-effect module. scripts/staging/deploy.mjs puts `import "../_shared/staging/install.ts";` on the first
// line of every function in its temporary copy, so the guard exists before any other module runs.
import { assertStagingRuntime, guardFetch, readGuardConfig } from './outboundGuard.ts';

const get = (name: string) => Deno.env.get(name);

assertStagingRuntime(get);
globalThis.fetch = guardFetch(globalThis.fetch.bind(globalThis), readGuardConfig(get));
