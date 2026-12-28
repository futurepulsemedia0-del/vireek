/** Bulk fix with undo. Previous values are kept in memory only, so undo lasts until the page is left. */
import { supabase } from '@/lib/supabase';
import { applyFix, type BulkSummary } from '@/lib/dataQualityApi';
import { mergeFixes, type DqFix } from '@/lib/dataQuality';

type Revert = () => Promise<boolean>;

/** Reads the current state first. Returns null when it cannot be read: that fix is then skipped. */
async function prepare(fix: DqFix): Promise<Revert | null> {
  if (fix.type === 'backfill_customer') {
    const { data, error } = await supabase.from('customers').select('phone, email, address').eq('id', fix.customerId).single();
    if (error || !data) return null;
    const before = data as Record<string, string | null>;
    return async () => {
      // Revert a field only if it still holds what we wrote, so later edits are never lost.
      const results = await Promise.all(Object.entries(fix.patch).map(([key, value]) =>
        supabase.from('customers').update({ [key]: before[key] ?? null }).eq('id', fix.customerId).eq(key, value as string).select('id')));
      return results.every((r) => !r.error && !!r.data?.length);
    };
  }
  if (fix.type === 'link_equipment') {
    const { count, error } = await supabase.from('job_equipment').select('job_id', { count: 'exact', head: true })
      .eq('job_id', fix.jobId).eq('equipment_id', fix.equipmentId);
    if (error) return null;
    if (count) return async () => true; // the link existed before: leave it
    return async () => {
      const r = await supabase.from('job_equipment').delete().eq('job_id', fix.jobId).eq('equipment_id', fix.equipmentId).select('job_id');
      return !r.error && !!r.data?.length;
    };
  }
  return null;
}

export async function applyBulkWithUndo(fixes: readonly DqFix[], batchSize = 5) {
  const queue = mergeFixes([...fixes]).filter((f) => f.type === 'backfill_customer' || f.type === 'link_equipment');
  const summary: BulkSummary = { applied: 0, duplicates: 0, failed: 0 };
  const reverts: Revert[] = [];
  for (let i = 0; i < queue.length; i += batchSize) {
    await Promise.all(queue.slice(i, i + batchSize).map(async (fix) => {
      try {
        const revert = await prepare(fix);
        if (!revert) { summary.failed += 1; return; }
        const r = await applyFix(fix);
        if (r.ok) { summary.applied += 1; reverts.push(revert); }
        else if (r.reason === 'duplicate') summary.duplicates += 1;
        else summary.failed += 1;
      } catch { summary.failed += 1; }
    }));
  }
  const undo = async () => {
    let reverted = 0;
    for (const revert of reverts) if (await revert().catch(() => false)) reverted += 1;
    return { reverted, skipped: reverts.length - reverted };
  };
  return { summary, undo };
}
