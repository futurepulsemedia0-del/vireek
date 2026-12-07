// supabase/functions/_shared/model-improvement/guard.ts
//
// Training-data pledge guard for EDGE FUNCTIONS (SQL pipelines use public.model_improvement_allowed()).
// Any code that lets one account's calls / transcripts / outcomes influence something that serves OTHER accounts, or that
// feeds a Vireek-wide model, prior, prompt, benchmark or dataset MUST call this first and skip the account when it returns false.
// Fail closed: a missing row, a NULL, a query error or an exception all mean "not allowed".
// See docs/compliance/model-improvement-pledge.md and src/lib/dataPromise/registry.ts.

/** Minimal slice of a Supabase service-role client (`admin.from(table)...`), so tests can pass a fake without supabase-js. */
export interface ModelImprovementReader {
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
}

export async function isModelImprovementAllowed(admin: ModelImprovementReader, accountOwnerId: string | null | undefined): Promise<boolean> {
  if (!accountOwnerId) return false;
  try {
    const { data, error } = await admin.from('model_improvement_settings').select('allow_model_improvement').eq('user_id', accountOwnerId).maybeSingle();
    if (error) return false;
    return data?.allow_model_improvement === true;
  } catch {
    return false;
  }
}

/** Keep only the accounts that allow model improvement (one query per account; use the SQL predicate for set-based work). */
export async function filterModelImprovementAllowed(admin: ModelImprovementReader, accountOwnerIds: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const id of accountOwnerIds) if (await isModelImprovementAllowed(admin, id)) out.push(id);
  return out;
}
