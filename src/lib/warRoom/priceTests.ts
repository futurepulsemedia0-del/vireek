import { supabase } from '@/lib/supabase';

export interface PriceTest {
  id: string; name: string; days: number; n: number; ctrl: number;
  lift: number; lo: number; hi: number; pending: string;
}
type Row = { id: string; price_test_id: string; price_test_arm: 'test' | 'control'; invoice_amount: number | null; invoice_status: string | null };

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const variance = (a: number[], m: number) => a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1);
const pct = (x: number) => Math.round(x * 1000) / 10;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function loadPriceTests(): Promise<PriceTest[]> {
  const tests = await supabase.from('price_tests').select('*').eq('status', 'running').order('created_at');
  if (tests.error) throw tests.error;
  if (!tests.data.length) return [];
  const jobs = await supabase.from('jobs').select('id,price_test_id,price_test_arm,invoice_amount,invoice_status')
    .in('price_test_id', tests.data.map((t) => t.id));
  if (jobs.error) throw jobs.error;
  return tests.data.map((t) => {
    const mine = (jobs.data as Row[]).filter((j) => j.price_test_id === t.id);
    const paid = (arm: Row['price_test_arm']) =>
      mine.filter((j) => j.price_test_arm === arm && j.invoice_status === 'paid').map((j) => Number(j.invoice_amount ?? 0));
    const a = paid('test'), b = paid('control');
    let lift = 0, lo = 0, hi = 0;
    if (a.length > 1 && b.length > 1 && mean(b) > 0) {
      const ma = mean(a), mb = mean(b);
      const half = 1.96 * Math.sqrt(variance(a, ma) / a.length + variance(b, mb) / b.length);
      lift = pct((ma - mb) / mb); lo = pct((ma - mb - half) / mb); hi = pct((ma - mb + half) / mb);
    }
    const open = mine.filter((j) => j.price_test_arm === 'test' && j.invoice_status !== 'paid').map((j) => j.id.slice(0, 8));
    return {
      id: String(t.id), name: esc(`${t.service_type} · $${t.test_price}`), days: t.days,
      n: a.length, ctrl: b.length, lift, lo, hi, pending: esc(open.slice(0, 10).join(', ')),
    };
  });
}

export async function closePriceTest(id: string, status: 'confirmed' | 'rolled_back') {
  const { error } = await supabase.from('price_tests').update({ status }).eq('id', id);
  if (error) throw error;
}
