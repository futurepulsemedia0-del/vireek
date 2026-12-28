import type { DqCheck } from '@/lib/dataQuality';

/** Quotes a CSV cell and neutralises spreadsheet formulas. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function issuesToCsv(checks: readonly DqCheck[]): string {
  const rows = checks.flatMap((c) => c.issues.map((i) => [c.severity, c.title, i.label, i.detail ?? '']));
  return [['severity', 'check', 'record', 'detail'], ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function downloadCsv(name: string, csv: string): void {
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
