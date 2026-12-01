// src/lib/sidecar/importRunner.ts
//
// Orchestrates one Sidecar file import in the browser: stream the file -> validate/normalize each row ->
// send 500-row batches to the server (which re-validates) -> finish the run -> hand back a summary and a full
// row-level issue list for the downloadable report. Memory stays bounded (one batch + the in-file dedupe map).
// A bad row never stops the import; a transport failure retries the batch (safe: the server upserts by
// fingerprint, so a repeated batch changes nothing). Dependencies are injected so it is fully testable.

import type { DateOrder, DecimalHint } from './valueParsers';
import type { SidecarEntity } from './columnDetect';
import { CsvStreamError, streamCsvRecords, type CsvStreamOptions } from './csvStream';
import { entityName, recordToDto } from './dto';
import { RowProcessor, type ImportSummary, type RowIssue } from './rowPipeline';

export const BATCH_ROWS = 500;

export interface RunnerDeps {
  startRun(entity: ReturnType<typeof entityName>, mode: 'dry_run' | 'commit', idempotencyKey: string): Promise<{ runId: string }>;
  ingest(runId: string, rows: Record<string, unknown>[]): Promise<{ accepted: number; rejected: { index: number; code: string }[] }>;
  finish(runId: string, status: 'completed' | 'failed' | 'cancelled', summary: FinishSummary): Promise<void>;
}
export interface FinishSummary {
  duplicates: number;
  rejected: number;
  warnings: number;
  byCode: Record<string, number>;
  errorCode?: string;
}
export interface RunnerOptions {
  source: AsyncIterable<Uint8Array>;
  entity: SidecarEntity;
  mapping: Readonly<Record<string, number | null>>;
  dateOrder: DateOrder;
  decimalSeparator: DecimalHint;
  mode: 'dry_run' | 'commit';
  idempotencyKey: string;
  deps: RunnerDeps;
  stream?: CsvStreamOptions;
  onProgress?: (p: { rowsRead: number; accepted: number; rejected: number }) => void;
  signal?: { cancelled: boolean };
  /** transport retries per batch (default 3) and the pause between them, injectable for tests */
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
}
export interface RunResult {
  status: 'completed' | 'failed' | 'cancelled';
  errorCode: string | null;
  summary: ImportSummary;
  /** client issues + server rejections, capped like the processor's issue list */
  issues: { row: number; field: string; code: string; severity: string }[];
  serverRejected: number;
  runId: string | null;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function runImport(o: RunnerOptions): Promise<RunResult> {
  const processor = new RowProcessor({ entity: o.entity, mapping: o.mapping, dateOrder: o.dateOrder, decimalSeparator: o.decimalSeparator });
  const name = entityName(o.entity);
  const sleep = o.sleep ?? defaultSleep;
  const retries = o.retries ?? 3;
  const { runId } = await o.deps.startRun(name, o.mode, o.idempotencyKey);
  const serverIssues: RowIssue[] = [];
  let serverRejected = 0;
  let accepted = 0;
  let batch: Record<string, unknown>[] = [];
  let batchRows: number[] = [];

  const sendBatch = async () => {
    if (batch.length === 0) return;
    let attempt = 0;
    for (;;) {
      try {
        const res = await o.deps.ingest(runId, batch);
        accepted += res.accepted;
        for (const rej of res.rejected) {
          serverRejected++;
          if (serverIssues.length < 1000) serverIssues.push({ row: batchRows[rej.index] ?? 0, field: 'row', code: `server_${rej.code}` as RowIssue['code'], severity: 'error' });
        }
        break;
      } catch (e) {
        if (++attempt > retries) throw e;
        await sleep(400 * 2 ** (attempt - 1));
      }
    }
    batch = [];
    batchRows = [];
  };

  let status: RunResult['status'] = 'completed';
  let errorCode: string | null = null;
  let rowNumber = 0;
  try {
    let header = true;
    for await (const cells of streamCsvRecords(o.source, o.stream)) {
      if (o.signal?.cancelled) {
        status = 'cancelled';
        break;
      }
      rowNumber++;
      if (header) {
        header = false;
        continue;
      }
      const outcome = processor.process(cells, rowNumber);
      if (outcome.kind === 'ok') {
        batch.push(recordToDto(outcome.record));
        batchRows.push(rowNumber);
        if (batch.length >= BATCH_ROWS) await sendBatch();
      }
      if (rowNumber % 200 === 0) {
        const s = processor.summary();
        o.onProgress?.({ rowsRead: s.rowsRead, accepted, rejected: s.rowsWithErrors + serverRejected });
      }
    }
    if (status !== 'cancelled') await sendBatch();
  } catch (e) {
    status = 'failed';
    errorCode = e instanceof CsvStreamError ? e.code : 'ingest_failed';
  }

  const summary = processor.summary();
  const issues = [...summary.issues, ...serverIssues];
  try {
    await o.deps.finish(runId, status, { duplicates: summary.duplicatesSkipped, rejected: summary.rowsWithErrors + serverRejected, warnings: summary.warnings, byCode: Object.fromEntries(Object.entries(summary.byCode).map(([k, v]) => [k, v ?? 0])), errorCode: errorCode ?? undefined });
  } catch {
    if (status === 'completed') {
      status = 'failed';
      errorCode = 'finish_failed';
    }
  }
  o.onProgress?.({ rowsRead: summary.rowsRead, accepted, rejected: summary.rowsWithErrors + serverRejected });
  return { status, errorCode, summary, issues, serverRejected, runId };
}
