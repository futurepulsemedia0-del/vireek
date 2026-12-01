// supabase/functions/_shared/sidecar/zip.ts
//
// Minimal streaming ZIP writer (method "stored", data descriptors, UTF-8 names, CRC-32). Used by the full-data
// export so the archive can be produced chunk by chunk without ever holding it in memory.
//  * No ZIP64: exceeding 4 GiB or 65 535 entries raises ZipLimitError instead of writing a corrupt archive.
//  * Entry names are validated (no traversal, absolute paths, backslashes or control characters) and unique.
// Pure: bytes in, bytes out through an injected sink.

export class ZipLimitError extends Error {
  readonly code: 'zip_too_large' | 'too_many_entries' | 'bad_entry_name' | 'duplicate_entry' | 'zip_closed';
  constructor(code: ZipLimitError['code']) {
    super(code);
    this.name = 'ZipLimitError';
    this.code = code;
  }
}

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32Update(crc: number, bytes: Uint8Array): number {
  let c = ~crc >>> 0;
  for (let i = 0; i < bytes.length; i++) c = (CRC_TABLE[(c ^ (bytes[i] as number)) & 0xff] as number) ^ (c >>> 8);
  return ~c >>> 0;
}
export const crc32 = (bytes: Uint8Array): number => crc32Update(0, bytes);

const MAX32 = 0xffffffff;

export function isSafeEntryName(name: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (name === '' || name.startsWith('/') || name.includes('\\') || /[\u0000-\u001F\u007F]/.test(name)) return false;
  if (new TextEncoder().encode(name).length > 255) return false;
  return !name.split('/').some((seg) => seg === '..' || seg === '.' || seg === '');
}

interface Entry {
  name: Uint8Array;
  crc: number;
  size: number;
  offset: number;
  dosTime: number;
  dosDate: number;
}

function dos(d: Date): { time: number; date: number } {
  const y = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    date: ((y - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

export class ZipWriter {
  private readonly sink: (chunk: Uint8Array) => void | Promise<void>;
  private readonly entries: Entry[] = [];
  private readonly names = new Set<string>();
  private offset = 0;
  private closed = false;

  constructor(sink: (chunk: Uint8Array) => void | Promise<void>) {
    this.sink = sink;
  }

  private async emit(b: Uint8Array): Promise<void> {
    this.offset += b.length;
    if (this.offset > MAX32) throw new ZipLimitError('zip_too_large');
    await this.sink(b);
  }

  async addFile(name: string, data: Uint8Array | AsyncIterable<Uint8Array>, modified: Date = new Date(Date.UTC(2026, 0, 1))): Promise<void> {
    if (this.closed) throw new ZipLimitError('zip_closed');
    if (!isSafeEntryName(name)) throw new ZipLimitError('bad_entry_name');
    if (this.names.has(name)) throw new ZipLimitError('duplicate_entry');
    if (this.entries.length >= 0xffff) throw new ZipLimitError('too_many_entries');
    this.names.add(name);
    const nameBytes = new TextEncoder().encode(name);
    const { time, date } = dos(modified);
    const localOffset = this.offset;

    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0808, true); // bit 3: sizes/crc in the data descriptor; bit 11: UTF-8 names
    h.setUint16(8, 0, true); // stored
    h.setUint16(10, time, true);
    h.setUint16(12, date, true);
    h.setUint16(26, nameBytes.length, true);
    await this.emit(new Uint8Array(h.buffer));
    await this.emit(nameBytes);

    let crc = 0;
    let size = 0;
    const feed = async (chunk: Uint8Array) => {
      if (chunk.length === 0) return;
      crc = crc32Update(crc, chunk);
      size += chunk.length;
      if (size > MAX32) throw new ZipLimitError('zip_too_large');
      await this.emit(chunk);
    };
    if (data instanceof Uint8Array) await feed(data);
    else for await (const chunk of data) await feed(chunk);

    const d = new DataView(new ArrayBuffer(16));
    d.setUint32(0, 0x08074b50, true);
    d.setUint32(4, crc, true);
    d.setUint32(8, size, true);
    d.setUint32(12, size, true);
    await this.emit(new Uint8Array(d.buffer));
    this.entries.push({ name: nameBytes, crc, size, offset: localOffset, dosTime: time, dosDate: date });
  }

  async finish(): Promise<void> {
    if (this.closed) throw new ZipLimitError('zip_closed');
    this.closed = true;
    const cdStart = this.offset;
    for (const e of this.entries) {
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0808, true);
      c.setUint16(10, 0, true);
      c.setUint16(12, e.dosTime, true);
      c.setUint16(14, e.dosDate, true);
      c.setUint32(16, e.crc, true);
      c.setUint32(20, e.size, true);
      c.setUint32(24, e.size, true);
      c.setUint16(28, e.name.length, true);
      c.setUint32(42, e.offset, true);
      await this.emit(new Uint8Array(c.buffer));
      await this.emit(e.name);
    }
    const cdSize = this.offset - cdStart;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, this.entries.length, true);
    end.setUint16(10, this.entries.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, cdStart, true);
    await this.emit(new Uint8Array(end.buffer));
  }
}
