// Tiny XML writer. Escapes text/attributes, strips characters that are illegal in XML 1.0, and formats money.
const ILLEGAL = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

export function esc(value: string): string {
  return value
    .replace(ILLEGAL, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Integer minor units -> "1234.50". Exact, no float math. Supports 2-decimal currencies only. */
export function money(minor: number): string {
  if (!Number.isSafeInteger(minor)) throw new RangeError('Amount must be a safe integer of minor units.');
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Decimal quantity with at most 4 decimals, trailing zeros trimmed ("2", "1.25"). */
export function qty(value: number): string {
  const s = (Math.round(value * 10000) / 10000).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}

/** Percentage with at most 4 decimals ("19", "7.5"). */
export function pct(value: number): string {
  return qty(value);
}

export const ymd = (iso: string): string => iso.replace(/-/g, '');

export type Node = string | { tag: string; attrs?: Record<string, string>; children?: Node[]; text?: string; keep?: boolean } | null | undefined | false;

export function el(tag: string, attrs: Record<string, string> | undefined, ...children: Node[]): Node {
  return { tag, attrs, children };
}
/** Like `el`, but an element with no children is still written (`<x/>`). CII requires some empty containers. */
export function elKeep(tag: string, attrs: Record<string, string> | undefined, ...children: Node[]): Node {
  return { tag, attrs, children, keep: true };
}
export function txt(tag: string, text: string, attrs?: Record<string, string>): Node {
  return { tag, attrs, text };
}

export function render(node: Node, depth = 0): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  const pad = '  '.repeat(depth);
  const attrs = Object.entries(node.attrs ?? {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  if (node.text !== undefined) return `${pad}<${node.tag}${attrs}>${esc(node.text)}</${node.tag}>\n`;
  const inner = (node.children ?? []).map((c) => render(c, depth + 1)).join('');
  if (!inner) return node.keep ? `${pad}<${node.tag}${attrs}/>\n` : '';
  return `${pad}<${node.tag}${attrs}>\n${inner}${pad}</${node.tag}>\n`;
}
