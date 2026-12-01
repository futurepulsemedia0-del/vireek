/**
 * Sidecar import wizard: source -> file -> match columns -> check (first 50 rows) -> import (dry run or real) -> result.
 * The file is parsed in the browser as a stream; only validated rows are sent (500 per request) and the server
 * re-validates them. Logic lives in src/lib/sidecar (csvStream, columnDetect, rowPipeline, importRunner).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useSidecarT } from '@/i18n/sidecarNamespace';
import { downloadTextFile } from '@/lib/importFile';
import { readXlsxToCsv } from '@/lib/xlsxReader';
import { ENTITY_FIELDS, detectMapping, type SidecarEntity } from '@/lib/sidecar/columnDetect';
import { CsvStreamError, readableToAsyncIterable, streamCsvRecords } from '@/lib/sidecar/csvStream';
import { runImport, type RunResult } from '@/lib/sidecar/importRunner';
import { csvSafe, previewRows, type ImportSummary } from '@/lib/sidecar/rowPipeline';
import { detectDateOrder, detectDecimalSeparator, type DateOrder, type DecimalHint } from '@/lib/sidecar/valueParsers';
import { finishRun, ingestBatch, startRun, type ExternalSource } from '@/lib/sidecarApi';
import { INPUT_CLASS, SELECT_CLASS, errCode, useOnline } from './shared';

const MAX_CSV_MB = 200;
const MAX_XLSX_MB = 25;
const STEPS = ['source', 'file', 'map', 'preview', 'import', 'done'] as const;
type Step = (typeof STEPS)[number];
const ENTITIES: SidecarEntity[] = ['invoice', 'payment', 'customer', 'job'];

interface Props {
  sources: ExternalSource[];
  initialSourceId: string | null;
}

const fileExt = (name: string) => name.toLowerCase().split('.').pop() ?? '';

async function* encodeOnce(text: string): AsyncGenerator<Uint8Array> {
  yield new TextEncoder().encode(text);
}
async function sourceOf(file: File): Promise<AsyncIterable<Uint8Array>> {
  if (fileExt(file.name) === 'xlsx') return encodeOnce((await readXlsxToCsv(await file.arrayBuffer())).csv);
  return readableToAsyncIterable(file.stream());
}

export function ImportWizard({ sources, initialSourceId }: Props) {
  const { t } = useSidecarT();
  const { toast } = useToast();
  const online = useOnline();
  const fileSources = useMemo(() => sources.filter((s) => s.status === 'active' && (s.connection_mode === 'csv' || s.connection_mode === 'xlsx')), [sources]);

  const [step, setStep] = useState<Step>('source');
  const [sourceId, setSourceId] = useState<string>(initialSourceId && fileSources.some((s) => s.id === initialSourceId) ? initialSourceId : (fileSources[0]?.id ?? ''));
  const [entity, setEntity] = useState<SidecarEntity>('invoice');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [headers, setHeaders] = useState<string[]>([]);
  const [sample, setSample] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [scores, setScores] = useState<Record<string, number>>({});
  const [dateOrder, setDateOrder] = useState<DateOrder>('mdy');
  const [dateStatus, setDateStatus] = useState<'certain' | 'ambiguous' | 'conflict'>('certain');
  const [decimal, setDecimal] = useState<DecimalHint>('.');
  const [decimalStatus, setDecimalStatus] = useState<'certain' | 'assumed' | 'conflict'>('assumed');
  const [confirmedFormats, setConfirmedFormats] = useState(false);
  const [dryFirst, setDryFirst] = useState(true);
  const [progress, setProgress] = useState({ rowsRead: 0, accepted: 0, rejected: 0 });
  const [result, setResult] = useState<(RunResult & { mode: 'dry_run' | 'commit' }) | null>(null);
  const cancelRef = useRef({ cancelled: false });
  const keyRef = useRef('');
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus(); // move focus to the new step for screen-reader and keyboard users
  }, [step]);

  const fields = ENTITY_FIELDS[entity];
  const required = fields.filter((f) => f.required);
  const missingRequired = required.filter((f) => mapping[f.key] == null).map((f) => t(`fields.${f.key}`));

  const recompute = useCallback((m: Record<string, number | null>, rows: string[][], ent: SidecarEntity) => {
    const col = (kind: string) => ENTITY_FIELDS[ent].filter((f) => f.kind === kind).map((f) => m[f.key]).filter((i): i is number => typeof i === 'number');
    const dates = col('date').flatMap((i) => rows.map((r) => r[i] ?? ''));
    const money = col('money').flatMap((i) => rows.map((r) => r[i] ?? ''));
    const d = detectDateOrder(dates);
    const c = detectDecimalSeparator(money);
    setDateOrder(d.order);
    setDateStatus(d.status);
    setDecimal(c.separator);
    setDecimalStatus(c.confidence);
    setConfirmedFormats(d.status === 'certain' && c.confidence !== 'conflict');
  }, []);

  const onFile = async (f: File | null) => {
    setFile(f);
    setFileError(null);
    if (!f) return;
    const ext = fileExt(f.name);
    if (!['csv', 'tsv', 'txt', 'xlsx'].includes(ext)) return setFileError(t('wizard.fileType'));
    if (f.size === 0) return setFileError(t('wizard.fileEmpty'));
    if (ext === 'xlsx' ? f.size > MAX_XLSX_MB * 1048576 : f.size > MAX_CSV_MB * 1048576) return setFileError(ext === 'xlsx' ? t('wizard.xlsxLimit', { mb: MAX_XLSX_MB }) : t('wizard.fileTooBig', { mb: MAX_CSV_MB }));
    setReading(true);
    try {
      const head: string[][] = [];
      for await (const rec of streamCsvRecords(await sourceOf(f), { maxRecords: 51 + 1_000_000 })) {
        head.push(rec);
        if (head.length >= 51) break;
      }
      const [h, ...rows] = head;
      if (!h || h.length === 0) return setFileError(t('wizard.fileEmpty'));
      const proposal = detectMapping(entity, h, rows);
      setHeaders(h);
      setSample(rows);
      setMapping(proposal.mapping);
      setScores(proposal.scores);
      recompute(proposal.mapping, rows, entity);
      setStep('map');
    } catch (e) {
      setFileError(e instanceof CsvStreamError ? t(`wizard.errors.${e.code}`) : t('wizard.fileUnreadable'));
    } finally {
      setReading(false);
    }
  };

  const setField = (key: string, value: string) => {
    const next = { ...mapping, [key]: value === '' ? null : Number(value) };
    setMapping(next);
    recompute(next, sample, entity);
  };

  const preview = useMemo(() => {
    if (step !== 'preview' || missingRequired.length > 0) return null;
    return previewRows({ entity, mapping, dateOrder, decimalSeparator: decimal }, sample);
  }, [step, entity, mapping, dateOrder, decimal, sample, missingRequired.length]);

  const start = async (mode: 'dry_run' | 'commit') => {
    if (!file || !sourceId) return;
    cancelRef.current = { cancelled: false };
    keyRef.current = `${sourceId.slice(0, 8)}:${entity}:${mode}:${crypto.randomUUID()}`;
    setProgress({ rowsRead: 0, accepted: 0, rejected: 0 });
    setResult(null);
    setStep('import');
    try {
      const r = await runImport({
        source: await sourceOf(file),
        entity,
        mapping,
        dateOrder,
        decimalSeparator: decimal,
        mode,
        idempotencyKey: keyRef.current,
        signal: cancelRef.current,
        onProgress: setProgress,
        deps: {
          startRun: async (name, m, key) => ({ runId: (await startRun({ source_id: sourceId, entity: name, mode: m, idempotency_key: key })).run_id }),
          ingest: async (runId, rows) => ingestBatch(runId, rows),
          finish: async (runId, status, s) => {
            await finishRun({ run_id: runId, status, duplicates: s.duplicates, rejected: s.rejected, warnings: s.warnings, by_code: s.byCode, error_code: s.errorCode });
          },
        },
      });
      setResult({ ...r, mode });
    } catch (e) {
      setResult({ mode, status: 'failed', errorCode: errCode(e), summary: emptySummary, issues: [], serverRejected: 0, runId: null });
    }
    setStep('done');
  };

  const downloadReport = () => {
    if (!result) return;
    const lines = ['row_number,field,code,message,severity', ...result.issues.map((i) => [String(i.row), csvSafe(i.field), csvSafe(i.code), csvSafe(t(`issues.${i.code}`, { defaultValue: i.code })), i.severity].join(','))];
    downloadTextFile(`sidecar-problems-${new Date().toISOString().slice(0, 10)}.csv`, `${lines.join('\r\n')}\r\n`);
    toast(t('page.done'), 'success');
  };

  const reset = () => {
    setStep('source');
    setFile(null);
    setResult(null);
    setHeaders([]);
    setSample([]);
  };

  if (fileSources.length === 0) {
    return <EmptyState title={t('sources.noneTitle')} description={t('sources.noneBody')} />;
  }

  const idx = STEPS.indexOf(step);
  const formatsOk = confirmedFormats;
  return (
    <Card padding="md" className="space-y-5" interactive={false}>
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-text-primary focus:outline-none">
          {t(`wizard.steps.${step}`)}
        </h2>
        <p className="text-xs text-text-secondary">{t('wizard.stepOf', { n: idx + 1, total: STEPS.length })}</p>
      </div>

      {step === 'source' && (
        <div className="space-y-4">
          <div>
            <label htmlFor="sc-source" className="mb-1.5 block text-sm font-medium text-text-primary">{t('sources.title')}</label>
            <select id="sc-source" className={SELECT_CLASS} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
              {fileSources.map((s) => (
                <option key={s.id} value={s.id}>{s.label} · {t(`sources.systems.${s.source_system}`)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sc-entity" className="mb-1.5 block text-sm font-medium text-text-primary">{t('wizard.entity')}</label>
            <select id="sc-entity" className={SELECT_CLASS} value={entity} onChange={(e) => setEntity(e.target.value as SidecarEntity)}>
              {ENTITIES.map((e) => (
                <option key={e} value={e}>{t(`wizard.entities.${e}`)}</option>
              ))}
            </select>
          </div>
          <Button onClick={() => setStep('file')} disabled={!sourceId}>{t('page.next')}</Button>
        </div>
      )}

      {step === 'file' && (
        <div className="space-y-3">
          <label htmlFor="sc-file" className="block text-sm font-medium text-text-primary">{t('wizard.chooseFile')}</label>
          <input id="sc-file" type="file" accept=".csv,.tsv,.txt,.xlsx" className={INPUT_CLASS} aria-describedby="sc-file-hint sc-file-err" onChange={(e) => void onFile(e.target.files?.[0] ?? null)} />
          <p id="sc-file-hint" className="text-xs text-text-secondary">{t('wizard.fileHint', { mb: MAX_CSV_MB })}</p>
          <p id="sc-file-err" role="alert" className="text-sm text-danger">{fileError}</p>
          {reading && <p role="status" className="text-sm text-text-secondary">{t('wizard.reading')}</p>}
          <Button variant="ghost" onClick={() => setStep('source')}>{t('page.back')}</Button>
        </div>
      )}

      {step === 'map' && (
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">{t('wizard.mapHint')} · {t('wizard.columnsFound', { n: headers.length })}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <div key={f.key}>
                <label htmlFor={`map-${f.key}`} className="mb-1 block text-sm font-medium text-text-primary">
                  {t(`fields.${f.key}`)} {f.required && <span className="text-xs text-text-secondary">({t('wizard.required')})</span>}
                </label>
                <select id={`map-${f.key}`} className={SELECT_CLASS} value={mapping[f.key] ?? ''} onChange={(e) => setField(f.key, e.target.value)}>
                  <option value="">{t('wizard.notMapped')}</option>
                  {headers.map((h, i) => (
                    <option key={`${h}-${i}`} value={i}>{h || `#${i + 1}`}</option>
                  ))}
                </select>
                {scores[f.key] !== undefined && mapping[f.key] != null && <p className="mt-0.5 text-xs text-text-secondary">{t('wizard.confidence')}: {Math.round((scores[f.key] ?? 0) * 100)}%</p>}
              </div>
            ))}
          </div>
          {fields.some((f) => f.kind === 'date' && mapping[f.key] != null) && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-text-primary">{t('wizard.dateOrder')}</legend>
              {(['mdy', 'dmy', 'ymd'] as DateOrder[]).map((o) => (
                <label key={o} className="flex items-center gap-2 text-sm text-text-primary">
                  <input type="radio" name="sc-date" checked={dateOrder === o} onChange={() => { setDateOrder(o); setConfirmedFormats(true); }} />
                  {t(`wizard.dateOrders.${o}`)}
                </label>
              ))}
              {dateStatus === 'ambiguous' && <p role="alert" className="text-sm text-danger">{t('wizard.dateAmbiguous')}</p>}
              {dateStatus === 'conflict' && <p role="alert" className="text-sm text-danger">{t('wizard.dateConflict')}</p>}
            </fieldset>
          )}
          {fields.some((f) => f.kind === 'money' && mapping[f.key] != null) && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-text-primary">{t('wizard.decimal')}</legend>
              {(['.', ','] as const).map((d) => (
                <label key={d} className="flex items-center gap-2 text-sm text-text-primary">
                  <input type="radio" name="sc-dec" checked={decimal === d} onChange={() => { setDecimal(d); setConfirmedFormats(true); }} />
                  {t(`wizard.decimals.${d}`)}
                </label>
              ))}
              {decimalStatus === 'conflict' && <p role="alert" className="text-sm text-danger">{t('wizard.decimalConflict')}</p>}
            </fieldset>
          )}
          {missingRequired.length > 0 && <p role="alert" className="text-sm text-danger">{t('wizard.missingRequired', { fields: missingRequired.join(', ') })}</p>}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep('file')}>{t('page.back')}</Button>
            <Button onClick={() => setStep('preview')} disabled={missingRequired.length > 0 || !formatsOk} disabledReason={missingRequired.length > 0 ? t('wizard.missingRequired', { fields: missingRequired.join(', ') }) : t('wizard.dateAmbiguous')}>{t('page.next')}</Button>
          </div>
        </div>
      )}

      {step === 'preview' && preview && (
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">{t('wizard.previewHint')}</p>
          <p role="status" className="text-sm text-text-primary">{t('wizard.previewIssues', { errors: preview.summary.rowsWithErrors, warnings: preview.summary.warnings })}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="mb-2 text-start text-sm font-medium text-text-primary">{t('wizard.previewTitle', { n: preview.outcomes.length })}</caption>
              <thead>
                <tr className="border-b border-border text-start text-text-secondary">
                  <th scope="col" className="py-1.5 pe-3 text-start">{t('wizard.rowCol')}</th>
                  {required.map((f) => (
                    <th key={f.key} scope="col" className="py-1.5 pe-3 text-start">{t(`fields.${f.key}`)}</th>
                  ))}
                  <th scope="col" className="py-1.5 text-start">{t('wizard.statusCol')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.outcomes.map((o, i) => (
                  <tr key={i} className="border-b border-border/60">
                    <td className="py-1.5 pe-3">{i + 2}</td>
                    {required.map((f) => (
                      <td key={f.key} className="py-1.5 pe-3">{sample[i]?.[mapping[f.key] as number] ?? ''}</td>
                    ))}
                    <td className="py-1.5">
                      {o.kind === 'error' ? <span className="text-danger">{t('wizard.hasErrors')}: {o.issues.filter((x) => x.severity === 'error').map((x) => t(`issues.${x.code}`)).join(', ')}</span> : t('wizard.ok')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex items-start gap-2 text-sm text-text-primary">
            <input type="checkbox" checked={dryFirst} onChange={(e) => setDryFirst(e.target.checked)} className="mt-1" />
            <span>{t('wizard.dryRun')}<span className="block text-xs text-text-secondary">{t('wizard.dryRunHint')}</span></span>
          </label>
          {!online && <p role="status" className="text-sm text-danger">{t('page.offline')}</p>}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep('map')}>{t('page.back')}</Button>
            <Button onClick={() => void start(dryFirst ? 'dry_run' : 'commit')} disabled={!online} disabledReason={t('page.offline')}>
              {dryFirst ? t('wizard.dryRunStart') : t('wizard.commit')}
            </Button>
          </div>
        </div>
      )}

      {step === 'import' && (
        <div className="space-y-3" aria-busy="true">
          <p role="status" aria-live="polite" className="text-sm text-text-primary">{t('wizard.running')} {t('wizard.progress', { rows: progress.rowsRead, accepted: progress.accepted, rejected: progress.rejected })}</p>
          <Button variant="secondary" onClick={() => { cancelRef.current.cancelled = true; }}>{t('wizard.cancelRun')}</Button>
        </div>
      )}

      {step === 'done' && result && (
        <div className="space-y-4">
          <p role="status" className={`text-base font-semibold ${result.status === 'failed' ? 'text-danger' : 'text-text-primary'}`}>
            {result.status === 'failed' ? t('wizard.resultFailed') : result.mode === 'dry_run' ? t('wizard.resultTitleDry') : t('wizard.resultTitleCommit')}
          </p>
          {result.errorCode && <p role="alert" className="text-sm text-danger">{t(`wizard.errors.${result.errorCode}`, { defaultValue: result.errorCode })}</p>}
          {result.status === 'cancelled' && <p className="text-sm text-text-secondary">{t('wizard.cancelled')}</p>}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-3">
            {[['summary', result.summary.rowsRead], ['accepted', result.summary.accepted - result.serverRejected], ['duplicates', result.summary.duplicatesSkipped], ['rejected', result.summary.rowsWithErrors + result.serverRejected], ['warnings', result.summary.warnings]].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between gap-3 border-b border-border/60 py-1.5">
                <dt className="text-text-secondary">{t(`wizard.${k}`)}</dt>
                <dd className="font-medium text-text-primary">{String(v)}</dd>
              </div>
            ))}
          </dl>
          {result.issues.length === 0 ? <p className="text-sm text-text-secondary">{t('wizard.noProblems')}</p> : (
            <div className="space-y-1">
              <Button variant="secondary" onClick={downloadReport}>{t('wizard.downloadReport')}</Button>
              {result.summary.issuesTruncated && <p className="text-xs text-text-secondary">{t('wizard.reportTruncated')}</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {result.mode === 'dry_run' && result.status === 'completed' && <Button tone="cta" onClick={() => void start('commit')} disabled={!online} disabledReason={t('page.offline')}>{t('wizard.importForReal')}</Button>}
            <Button variant="ghost" onClick={reset}>{t('wizard.startOver')}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

const emptySummary: ImportSummary = { rowsRead: 0, accepted: 0, duplicatesSkipped: 0, rowsWithErrors: 0, warnings: 0, byCode: {}, issues: [], issuesTruncated: false };
