/**
 * Shared helpers for the staff registers (contract commitments, enterprise risks): BOM-safe CSV reading and a
 * browser download. Parsing and cell escaping reuse the existing helpers (csvPreview.parseCsv, cashConversion/csv.toCsv).
 */

/** Excel often saves CSV with a UTF-8 BOM; it would otherwise end up inside the first header name. */
export const stripBom = (text: string): string => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/** Downloads CSV text. `toCsv` already starts with a BOM, so none is added here. */
export function downloadCsvFile(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
