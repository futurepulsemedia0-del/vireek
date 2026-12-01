// supabase/functions/_shared/sidecar/exportFormat.ts
//
// Serializers for the full-data export. JSON is the lossless copy; CSV is the spreadsheet-friendly copy and is
// therefore formula-injection safe (a leading = + - @ TAB CR gets a quote prefix) at the cost of that one char.
// Pure.

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s: string;
  if (typeof v === 'string') s = v;
  else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') s = String(v);
  else s = JSON.stringify(v); // jsonb / arrays
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const csvLine = (cells: readonly unknown[]): string => `${cells.map(csvCell).join(',')}\r\n`;

/** Column set = union over all rows in first-seen order, so a sparse first row can not drop a later column. */
export function columnsOf(rows: readonly Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) seen.add(k);
  return [...seen];
}

export function rowsToCsv(rows: readonly Record<string, unknown>[], columns: readonly string[] = columnsOf(rows)): string {
  let out = csvLine(columns);
  for (const r of rows) out += csvLine(columns.map((c) => r[c]));
  return out;
}

export function rowsToJson(rows: readonly Record<string, unknown>[]): string {
  return `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`;
}

export function safeFileStem(table: string): string {
  return table.replace(/[^a-z0-9_]/gi, '_').slice(0, 100);
}
