/**
 * Minimal, dependency-free parser for docs/methodology/outcome-verification.md.
 * Supports exactly what that file uses: front matter, #/##, paragraphs, bullet and numbered lists,
 * pipe tables, **bold** and `code`. Output is plain data; the page renders it as React elements
 * (no dangerouslySetInnerHTML), so the file's content can never inject markup.
 * Keep this file free of React and path aliases so tests and scripts can load it directly.
 */

export type Inline = { kind: 'text' | 'bold' | 'code'; text: string };
export type Block =
  | { type: 'h1' | 'h2'; id: string; inline: Inline[] }
  | { type: 'p'; inline: Inline[] }
  | { type: 'ul' | 'ol'; items: Inline[][] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] };

export interface MethodologyDoc {
  meta: Record<string, string>;
  blocks: Block[];
  history: Array<{ version: string; date: string; change: string }>;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    if (m.index > last) out.push({ kind: 'text', text: src.slice(last, m.index) });
    out.push(m[1] !== undefined ? { kind: 'bold', text: m[1] } : { kind: 'code', text: m[2] });
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ kind: 'text', text: src.slice(last) });
  return out;
}

export const plain = (inl: readonly Inline[]): string => inl.map((i) => i.text).join('');

export function slug(text: string): string {
  return text.toLowerCase().replace(/`/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function splitFrontMatter(raw: string): { meta: Record<string, string>; body: string } {
  const text = raw.replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) return { meta: {}, body: text };
  const end = text.indexOf('\n---\n', 4);
  if (end === -1) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of text.slice(4, end).split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: text.slice(end + 5) };
}

const cells = (line: string): string[] => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isDivider = (line: string): boolean => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line.trim());

export function parseMethodology(raw: string): MethodologyDoc {
  const { meta, body } = splitFrontMatter(raw);
  const lines = body.split('\n');
  const blocks: Block[] = [];
  const history: MethodologyDoc['history'] = [];
  let inHistory = false;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const h = /^(#{1,2})\s+(.*)$/.exec(line);
    if (h) {
      const type = h[1].length === 1 ? 'h1' : 'h2';
      blocks.push({ type, id: slug(h[2]), inline: parseInline(h[2]) });
      inHistory = type === 'h2' && /version history/i.test(h[2]);
      i++; continue;
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const head = cells(line).map(parseInline);
      const rows: Inline[][][] = [];
      const raws: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { raws.push(cells(lines[i])); rows.push(cells(lines[i]).map(parseInline)); i++; }
      blocks.push({ type: 'table', head, rows });
      if (inHistory) for (const r of raws) if (r.length >= 3) history.push({ version: r[0], date: r[1], change: r[2] });
      continue;
    }
    const ul = /^[-*]\s+(.*)$/.exec(line);
    const ol = /^\d+\.\s+(.*)$/.exec(line);
    if (ul || ol) {
      const ordered = !!ol;
      const re = ordered ? /^\d+\.\s+(.*)$/ : /^[-*]\s+(.*)$/;
      const items: Inline[][] = [];
      while (i < lines.length) {
        const m = re.exec(lines[i]);
        if (!m) break;
        let t = m[1];
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i])) { t += ' ' + lines[i].trim(); i++; }
        items.push(parseInline(t));
      }
      blocks.push({ type: ordered ? 'ol' : 'ul', items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,2}\s|[-*]\s|\d+\.\s)/.test(lines[i]) && !(lines[i].trim().startsWith('|') && i + 1 < lines.length && isDivider(lines[i + 1]))) { para.push(lines[i].trim()); i++; }
    blocks.push({ type: 'p', inline: parseInline(para.join(' ')) });
  }
  return { meta, blocks, history };
}

/** Plain text of one block, for the PDF and for tests. */
export function blockText(b: Block): string[] {
  if (b.type === 'h1' || b.type === 'h2' || b.type === 'p') return [plain(b.inline)];
  if (b.type === 'ul') return b.items.map((x) => `- ${plain(x)}`);
  if (b.type === 'ol') return b.items.map((x, n) => `${n + 1}. ${plain(x)}`);
  return [b.head.map(plain).join(' | '), ...b.rows.map((r) => r.map(plain).join(' | '))];
}

export function methodologyFilename(version: string): string {
  return `vireek-outcome-verification-v${version.replace(/[^0-9A-Za-z.-]/g, '')}.pdf`;
}
