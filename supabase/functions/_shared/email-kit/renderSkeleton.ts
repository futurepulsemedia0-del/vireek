// Pure renderer for the generated skeletons (no Deno or DOM APIs).
export type Item = Record<string, string | number | null | undefined>;
export type SkeletonData = Record<string, string | number | Item[] | null | undefined>;

const esc = (v: unknown) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderSkeleton(tpl: string, data: SkeletonData): { html: string; text: string } {
  const get = (key: string, item?: Item): unknown => (key.startsWith("item.") ? item?.[key.slice(5)] : data[key]);
  const fill = (s: string, item?: Item): string =>
    s
      .replace(/<!--if:([\w.]+)-->([\s\S]*?)<!--\/if:\1-->/g, (_, k: string, inner: string) => (get(k, item) ? fill(inner, item) : ""))
      .replace(/\{\{([\w.]+)\}\}/g, (_, key: string) => {
        const v = get(key, item);
        if (v === undefined || v === null || v === "") throw new Error(`Missing variable: ${key}`);
        if (/(^|_|\.)url$/.test(key) && !/^(https:|mailto:)/.test(String(v))) throw new Error(`Unsafe URL: ${key}`);
        return esc(v);
      });
  const list = (s: string) =>
    s.replace(/<!--each:(\w+)-->([\s\S]*?)<!--\/each:\1-->/g, (_, name: string, row: string) => {
      const rows = data[name];
      if (!Array.isArray(rows)) throw new Error(`Missing list: ${name}`);
      return rows.map((item) => fill(row, item)).join("");
    });
  // Each part is filled exactly once, so user data is never expanded as a template.
  const html = tpl
    .split(/(<!--if:steps-->[\s\S]*?<!--\/if:steps-->|<!--each:\w+-->[\s\S]*?<!--\/each:\w+-->)/)
    .map((part) => {
      if (part.startsWith("<!--each:")) return list(part);
      if (part.startsWith("<!--if:steps-->")) {
        const steps = data.steps;
        return Array.isArray(steps) && steps.length ? list(part.slice("<!--if:steps-->".length, -"<!--/if:steps-->".length)) : "";
      }
      return fill(part);
    })
    .join("");
  const text = html
    .replace(/<(style|title)[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<div style="display:none[\s\S]*?<\/div>/g, "")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, "$2 ($1)")
    .replace(/<\/(div|tr)>|<br>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  return { html, text };
}
