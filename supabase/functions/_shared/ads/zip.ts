// Reads the FIRST file of a ZIP archive (Microsoft Advertising report downloads are single-file ZIPs).
// Supports "stored" and "deflate" entries only; sizes come from the central directory, so archives written in
// streaming mode (zero sizes in the local header) work too.

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

export async function unzipFirstFile(zip: Uint8Array, maxBytes = 50 * 1024 * 1024): Promise<Uint8Array> {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65_535); i--) {
    if (u32(zip, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a ZIP archive.");
  const cd = u32(zip, eocd + 16);
  if (u32(zip, cd) !== 0x02014b50) throw new Error("Corrupt ZIP directory.");
  const method = u16(zip, cd + 10);
  const compSize = u32(zip, cd + 20);
  const size = u32(zip, cd + 24);
  const local = u32(zip, cd + 42);
  if (size > maxBytes) throw new Error("Report is too large.");
  if (u32(zip, local) !== 0x04034b50) throw new Error("Corrupt ZIP entry.");
  const start = local + 30 + u16(zip, local + 26) + u16(zip, local + 28);
  const data = zip.subarray(start, start + compSize);
  if (method === 0) return data.slice();
  if (method !== 8) throw new Error(`Unsupported ZIP compression method ${method}.`);
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
