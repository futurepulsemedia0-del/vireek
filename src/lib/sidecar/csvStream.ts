// src/lib/sidecar/csvStream.ts
//
// Streaming CSV/TSV reader for the Sidecar import pipeline. Unlike importFile.ts (whole file in memory,
// 5 000-row cap) this never holds more than one chunk plus the current record, so a multi-hundred-MB export
// from an incumbent system can be validated row by row. Pure: no DOM, no network, no storage.
//
// Handles: UTF-8 BOM, UTF-16 LE/BE BOM, Windows-1252 fallback, , ; TAB | delimiters, quoted delimiters and
// newlines, "" escapes, CRLF / LF / lone CR line ends (also when a chunk boundary splits CRLF), blank lines,
// ragged rows. Hard limits turn runaway input into a typed CsvStreamError instead of memory exhaustion.

import { detectDelimiter } from '../importFile';

export type CsvStreamErrorCode =
  | 'unterminated_quote'
  | 'field_too_large'
  | 'too_many_records'
  | 'too_many_bytes'
  | 'encoding_mismatch'
  | 'empty_file';

export class CsvStreamError extends Error {
  readonly code: CsvStreamErrorCode;
  constructor(code: CsvStreamErrorCode) {
    super(code);
    this.name = 'CsvStreamError';
    this.code = code;
  }
}

export const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;
export const DEFAULT_MAX_RECORDS = 1_000_000;
export const DEFAULT_MAX_FIELD_CHARS = 100_000;
const SNIFF_BYTES = 64 * 1024;

/** Incremental RFC-4180-style record parser. Feed text pieces with push(); call finish() once at the end. */
export class CsvRecordParser {
  private readonly delimiter: string;
  private readonly maxFieldChars: number;
  private field = '';
  private fieldQuoted = false;
  private record: string[] = [];
  private inQuotes = false;
  private quotePending = false; // saw a quote while inside quotes; next char decides: escaped quote or close
  private skipLF = false; // previous char was CR; swallow a directly following LF (even across chunks)

  constructor(delimiter: string, maxFieldChars: number = DEFAULT_MAX_FIELD_CHARS) {
    this.delimiter = delimiter;
    this.maxFieldChars = maxFieldChars;
  }

  push(text: string, emit: (record: string[]) => void): void {
    for (let i = 0; i < text.length; i++) {
      const ch = text[i] as string;
      if (this.skipLF) {
        this.skipLF = false;
        if (ch === '\n') continue;
      }
      if (this.inQuotes) {
        if (this.quotePending) {
          if (ch === '"') {
            this.append('"');
            this.quotePending = false;
            continue;
          }
          this.inQuotes = false; // the previous quote closed the field; handle ch as unquoted below
          this.quotePending = false;
        } else {
          if (ch === '"') this.quotePending = true;
          else this.append(ch);
          continue;
        }
      }
      if (ch === '"' && this.field === '' && !this.fieldQuoted) {
        this.inQuotes = true;
        this.fieldQuoted = true;
      } else if (ch === this.delimiter) {
        this.endField();
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r') this.skipLF = true;
        this.endRecord(emit);
      } else {
        this.append(ch);
      }
    }
  }

  finish(emit: (record: string[]) => void): void {
    if (this.inQuotes && !this.quotePending) throw new CsvStreamError('unterminated_quote');
    this.inQuotes = false;
    this.quotePending = false;
    if (this.field !== '' || this.fieldQuoted || this.record.length > 0) this.endRecord(emit);
  }

  private append(ch: string): void {
    this.field += ch;
    if (this.field.length > this.maxFieldChars) throw new CsvStreamError('field_too_large');
  }

  private endField(): void {
    this.record.push(this.field);
    this.field = '';
    this.fieldQuoted = false;
  }

  private endRecord(emit: (record: string[]) => void): void {
    const blank = this.record.length === 0 && this.field === '' && !this.fieldQuoted;
    if (blank) return; // empty line
    this.endField();
    const out = this.record;
    this.record = [];
    emit(out);
  }
}

function concat(parts: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Decodes a byte stream to text, sniffing BOM / UTF-8 validity on the first 64 KB. Never loads the whole file. */
export async function* decodeChunks(source: AsyncIterable<Uint8Array>, maxBytes: number = DEFAULT_MAX_BYTES): AsyncGenerator<string> {
  const st: { decoder: TextDecoder | null } = { decoder: null }; // object holder: closures assign it, so no stale narrowing
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  let total = 0;

  const safeDecode = (bytes: Uint8Array, stream: boolean): string => {
    try {
      return (st.decoder as TextDecoder).decode(bytes, { stream });
    } catch {
      throw new CsvStreamError('encoding_mismatch'); // strict UTF-8 hit invalid bytes after the sniffed window
    }
  };

  const start = (head: Uint8Array): Uint8Array => {
    if (head[0] === 0xff && head[1] === 0xfe) {
      st.decoder = new TextDecoder('utf-16le');
      return head.subarray(2);
    }
    if (head[0] === 0xfe && head[1] === 0xff) {
      st.decoder = new TextDecoder('utf-16be');
      return head.subarray(2);
    }
    const skip = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(head.subarray(skip), { stream: true });
      st.decoder = new TextDecoder('utf-8', { fatal: true });
    } catch {
      st.decoder = new TextDecoder('windows-1252'); // Excel "CSV (Comma delimited)" on Windows
      return head;
    }
    return head.subarray(skip);
  };

  for await (const chunk of source) {
    total += chunk.length;
    if (total > maxBytes) throw new CsvStreamError('too_many_bytes');
    if (st.decoder === null) {
      pending.push(chunk);
      pendingBytes += chunk.length;
      if (pendingBytes < SNIFF_BYTES) continue;
      const body = start(concat(pending, pendingBytes));
      pending = [];
      pendingBytes = 0;
      const text = safeDecode(body, true);
      if (text) yield text;
    } else {
      const text = safeDecode(chunk, true);
      if (text) yield text;
    }
  }
  if (st.decoder === null && pendingBytes > 0) {
    const body = start(concat(pending, pendingBytes));
    const text = safeDecode(body, true);
    if (text) yield text;
  }
  if (st.decoder !== null) {
    const tail = safeDecode(new Uint8Array(0), false);
    if (tail) yield tail;
  }
}

export interface CsvStreamOptions {
  delimiter?: string;
  maxRecords?: number;
  maxBytes?: number;
  maxFieldChars?: number;
}

/** Yields one string[] per record (the header record included). Throws CsvStreamError on hard-limit violations. */
export async function* streamCsvRecords(source: AsyncIterable<Uint8Array>, options: CsvStreamOptions = {}): AsyncGenerator<string[]> {
  const maxRecords = options.maxRecords ?? DEFAULT_MAX_RECORDS;
  let parser: CsvRecordParser | null = null;
  let count = 0;
  const buffer: string[][] = [];
  const emit = (r: string[]) => {
    buffer.push(r);
  };
  for await (const text of decodeChunks(source, options.maxBytes)) {
    if (parser === null) parser = new CsvRecordParser(options.delimiter ?? detectDelimiter(text), options.maxFieldChars);
    parser.push(text, emit);
    for (const rec of buffer) {
      if (++count > maxRecords) throw new CsvStreamError('too_many_records');
      yield rec;
    }
    buffer.length = 0;
  }
  if (parser !== null) {
    parser.finish(emit);
    for (const rec of buffer) {
      if (++count > maxRecords) throw new CsvStreamError('too_many_records');
      yield rec;
    }
  }
  if (count === 0) throw new CsvStreamError('empty_file');
}

/** Adapts a WHATWG ReadableStream (e.g. File.stream()) to an async iterable and always releases the reader lock. */
export async function* readableToAsyncIterable(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}
