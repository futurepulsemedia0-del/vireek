import { supabase } from '@/lib/supabase';
import { getReport } from '@/lib/inspectionReports';

/** Creates a $0-priced draft quote from failed checklist items. Returns the existing draft if this report already has one. */
export async function createQuoteFromInspection(reportId: string, ownerId: string): Promise<{ id: string; existing: boolean }> {
  const { report } = await getReport(reportId);
  const failed = report.checklist.filter((item) => item.result === 'fail');
  if (!failed.length) throw new Error('NO_FAILED_ITEMS');
  const marker = `Inspection ${report.report_number}`;

  const found = await supabase.from('quotes').select('id').eq('user_id', ownerId).eq('ai_detected_issue', marker).limit(1);
  if (found.error) throw found.error;
  if (found.data?.length) return { id: found.data[0].id as string, existing: true };

  const { data, error } = await supabase
    .from('quotes')
    .insert({
      user_id: ownerId,
      customer_name: report.customer_name,
      customer_email: report.customer_email,
      customer_phone: report.customer_phone,
      line_items: failed.map((item) => ({ description: [item.label, item.note].filter(Boolean).join(' — '), quantity: 1, unit_price_cents: 0 })),
      tax_percent: 0,
      status: 'draft',
      ai_generated: false,
      ai_detected_issue: marker,
    })
    .select('id')
    .single();
  if (error) throw error;
  return { id: data.id as string, existing: false };
}

export function downloadCsv(name: string, lines: string[][]): void {
  // A leading =, +, -, @ would be run as a formula by spreadsheet apps.
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
