import { supabase } from '@/lib/supabase';

export interface EvidenceManifestSummary { export_id: string; row_count: number; first_seq: number | null; last_seq: number | null; rows_sha256: string }
export interface AuditorExportResult { filename: string; package: { manifest: EvidenceManifestSummary & Record<string, unknown>; rows: unknown[] } }
export type AuditorExportError = 'forbidden' | 'not_configured' | 'rate_limited' | 'too_large' | 'blocked' | 'integrity' | 'invalid' | 'failed';

export class AuditorExportFailure extends Error {
  constructor(public code: AuditorExportError) { super(code); this.name = 'AuditorExportFailure'; }
}

/** Owner-only. The server writes an audit row, verifies the chain, de-identifies and returns the package. Nothing is cached client-side. */
export async function requestAuditorExport(input: { recipient?: string; purpose?: string; from_seq?: number; to_seq?: number }): Promise<AuditorExportResult> {
  const { data, error } = await supabase.functions.invoke('results-plan-auditor-export', { body: input });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new AuditorExportFailure(status === 403 ? 'forbidden' : status === 503 ? 'not_configured' : status === 429 ? 'rate_limited' : status === 413 ? 'too_large' : status === 422 ? 'blocked' : status === 409 ? 'integrity' : status === 400 ? 'invalid' : 'failed');
  }
  const r = data as AuditorExportResult | null;
  if (!r?.package?.manifest || !Array.isArray(r.package.rows) || typeof r.filename !== 'string') throw new AuditorExportFailure('failed');
  return r;
}

/** Safe file name: the server value is only used after stripping everything but a-z 0-9 . _ - */
export function safeExportFilename(name: string): string {
  const s = name.replace(/[^A-Za-z0-9._-]/g, '');
  return s.endsWith('.json') && s.length > 5 ? s : 'vireek-evidence-package.json';
}

export function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = safeExportFilename(filename); a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
