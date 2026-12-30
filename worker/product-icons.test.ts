import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM build script without types
import { PRODUCTS } from '../scripts/brand/product-identity.mjs'
import { iconAssets, PRODUCT_HOSTS, productIconPath } from './product-icons'

const ICONS = ['/favicon.svg', '/favicon.ico', '/favicon-96x96.png', '/apple-touch-icon.png']

/** Records what was asked for; answers 404 for paths listed in `missing`. */
function fakeAssets(missing: string[] = []) {
  const asked: string[] = []
  return {
    asked,
    async fetch(request: Request) {
      const { pathname } = new URL(request.url)
      asked.push(pathname)
      return missing.includes(pathname) ? new Response('nf', { status: 404 }) : new Response(pathname)
    },
  }
}

const get = async (assets: ReturnType<typeof iconAssets>, url: string) => (await assets.fetch(new Request(url))).text()

describe('product icons', () => {
  it('lists the same hosts as the generator', () => {
    expect([...PRODUCT_HOSTS].sort()).toEqual(Object.keys(PRODUCTS).sort())
  })

  it.each([...PRODUCT_HOSTS])('%s.vireek.com gets its own icon set', (host) => {
    for (const icon of ICONS) {
      expect(productIconPath(`${host}.vireek.com`, icon)).toBe(`/brand/products/${host}${icon}`)
    }
  })

  it.each(['vireek.com', 'www.vireek.com', 'app.vireek.com', 'pay.vireek.com', 'support.vireek.com', 'trust.vireek.com', 'book.customer.com', 'platform.vireek.com.evil.com'])(
    '%s keeps the default icon',
    async (host) => {
      const assets = fakeAssets()
      expect(await get(iconAssets(assets), `https://${host}/favicon.svg`)).toBe('/favicon.svg')
      expect(assets.asked).toEqual(['/favicon.svg'])
    },
  )

  it('serves the coloured file from the public URL', async () => {
    expect(await get(iconAssets(fakeAssets()), 'https://platform.vireek.com/favicon.ico')).toBe('/brand/products/platform/favicon.ico')
  })

  it('falls back to the default icon when the coloured file was not built', async () => {
    const assets = fakeAssets(['/brand/products/api/favicon.svg'])
    expect(await get(iconAssets(assets), 'https://api.vireek.com/favicon.svg')).toBe('/favicon.svg')
  })

  it('leaves other files on a coloured host alone', async () => {
    expect(await get(iconAssets(fakeAssets()), 'https://one.vireek.com/assets/app.js')).toBe('/assets/app.js')
  })

  it('can force the staging set on a separate domain', async () => {
    expect(await get(iconAssets(fakeAssets(), 'staging'), 'https://staging.example.test/favicon.svg')).toBe('/brand/products/staging/favicon.svg')
  })
})
