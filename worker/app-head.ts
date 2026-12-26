// Head tags for HTML served by app.vireek.com. The built shell describes the public marketing site; on the app host it
// must describe the signed-in product, point at this origin and carry no marketing structured data or feeds.
// Pure string work (no HTMLRewriter) so it runs under Vitest exactly as it runs in the Worker.

export const APP_TITLE = 'Vireek — Dashboard'
export const APP_DESCRIPTION = 'Sign in to your Vireek dashboard: calls, leads, jobs and your team in one app.'

/** Embeds and the offline page keep their own head. */
const KEEP_AS_IS = /^\/(?:embed\/|badge(?:\/|$)|offline)/

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function setMeta(html: string, attr: 'name' | 'property', key: string, content: string): string {
  const re = new RegExp(`<meta\\b[^>]*\\b${attr}="${key}"[^>]*>`, 'i')
  const tag = `<meta ${attr}="${key}" content="${escapeAttr(content)}" />`
  // Function replacers: a "$" in the content must never be read as a replacement pattern.
  return re.test(html) ? html.replace(re, () => tag) : html.replace(/<\/head>/i, () => `${tag}</head>`)
}

export function appHead(html: string, url: URL): string {
  // Path only: query strings can carry one-time tokens and must not be copied into the page.
  const self = `${url.origin}${url.pathname}`
  let out = html
    .replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*\btype="application\/rss\+xml"[^>]*>/gi, '')
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${APP_TITLE}</title>`)
    .replace(/<\/head>/i, () => `<link rel="canonical" href="${escapeAttr(self)}" /></head>`)
  out = setMeta(out, 'name', 'description', APP_DESCRIPTION)
  out = setMeta(out, 'name', 'robots', 'noindex, nofollow')
  out = setMeta(out, 'property', 'og:url', self)
  out = setMeta(out, 'property', 'og:title', APP_TITLE)
  out = setMeta(out, 'property', 'og:description', APP_DESCRIPTION)
  out = setMeta(out, 'property', 'og:image:alt', APP_TITLE)
  out = setMeta(out, 'name', 'twitter:title', APP_TITLE)
  out = setMeta(out, 'name', 'twitter:description', APP_DESCRIPTION)
  return out
}

export async function rewriteAppShell(res: Response, url: URL): Promise<Response> {
  if (!res.body || KEEP_AS_IS.test(url.pathname)) return res
  if (!(res.headers.get('content-type') ?? '').includes('text/html')) return res
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.delete('etag')
  return new Response(appHead(await res.text(), url), { status: res.status, headers })
}
