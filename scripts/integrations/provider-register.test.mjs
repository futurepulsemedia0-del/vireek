// node --test scripts/integrations/provider-register.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { PROVIDERS } from '../lib/providerCatalog.mjs'
import {
  OWNER_COLUMNS, TODO, BEGIN_MARK, END_MARK,
  scanSources, unclassifiedHosts, parseRegister, mergeRows, coverage, missingProviders,
  renderGenerated, renderRegister, todoCount,
} from './provider-register.mjs'

const HEADER = `| ${OWNER_COLUMNS.join(' | ')} |\n|${OWNER_COLUMNS.map(() => '---').join('|')}|`
const row = (...cells) => `| ${[...cells, ...Array(OWNER_COLUMNS.length).fill('')].slice(0, OWNER_COLUMNS.length).join(' | ')} |`
const file = (dir, text) => ({ dir, path: `supabase/functions/${dir}/index.ts`, text })

const FIXTURE = [
  file('stripe-webhook', `const k = Deno.env.get('STRIPE_SECRET_KEY') ?? 'sk_live_SHOULD_NEVER_APPEAR'; if (t === 'invoice.paid' || t === "charge.refunded") {} fetch('https://api.stripe.com/v1/x')`),
  file('issue-refund', `const k = Deno.env.get("STRIPE_SECRET_KEY")`),
  file('_shared', `Deno.env.get('TWILIO_AUTH_TOKEN')`),
  file('send-sms', `await fetch('https://api.twilio.com/2010-04-01')`),
  file('weather-check', `await fetch('https://api.open-meteo.com/v1/forecast'); await fetch('https://api.weather.gov/points')`),
  file('unrelated', `console.log('nothing here')`),
]

test('catalog slugs and display names are unique', () => {
  assert.equal(new Set(PROVIDERS.map((p) => p[1])).size, PROVIDERS.length)
  assert.equal(new Set(PROVIDERS.map((p) => p[0])).size, PROVIDERS.length)
  for (const p of PROVIDERS) for (const re of p.slice(2)) assert.ok(!re.global, `${p[1]} pattern must not use /g`)
})

test('scanSources finds env names, functions, inbound endpoints and Stripe events', () => {
  const found = scanSources(FIXTURE)
  const stripe = found.find((p) => p.slug === 'stripe')
  assert.deepEqual(stripe.envVars, ['STRIPE_SECRET_KEY'])
  assert.deepEqual(stripe.functions, ['issue-refund', 'stripe-webhook'])
  assert.deepEqual(stripe.inboundEndpoints, ['stripe-webhook'])
  assert.deepEqual(stripe.eventsHandled, ['charge.refunded', 'invoice.paid'])
  assert.deepEqual(stripe.hosts, ['api.stripe.com'])
  const twilio = found.find((p) => p.slug === 'twilio')
  assert.deepEqual(twilio.envVars, ['TWILIO_AUTH_TOKEN'], 'env read in _shared counts')
  assert.deepEqual(twilio.functions, ['send-sms'], '_shared is never listed as a function')
  assert.ok(!found.some((p) => p.slug === 'vapi'), 'providers with no evidence are not reported')
})

test('rendered output never contains secret values, only names', () => {
  const md = renderGenerated(scanSources(FIXTURE), unclassifiedHosts(FIXTURE))
  assert.ok(md.includes('STRIPE_SECRET_KEY'))
  assert.ok(!md.includes('sk_live_SHOULD_NEVER_APPEAR'))
})

test('unclassifiedHosts lists unknown literal fetch targets and ignores known/test hosts', () => {
  const files = [...FIXTURE, file('x', `fetch('https://api.lob.com/v1'); fetch('https://evil.test/x'); fetch('https://localhost/y')`)]
  assert.deepEqual(unclassifiedHosts(files).map((u) => u.host), ['api.lob.com', 'api.weather.gov'])
})

test('parseRegister reads rows and rejects malformed tables', () => {
  const ok = parseRegister(`# T\n\nintro\n\n${HEADER}\n${row('Stripe', 'Ali')}\n`)
  assert.equal(ok.rows.length, 1)
  assert.equal(ok.rows[0].cells[1], 'Ali')
  assert.throws(() => parseRegister(`${HEADER.replace('Provider', 'Vendor')}\n`), /header changed/)
  assert.throws(() => parseRegister(`${HEADER}\n| Stripe | only | three |\n`), /has 3 cells/)
  assert.throws(() => parseRegister(`${HEADER}\n${row('Stripe')}\n${BEGIN_MARK}\n`), /unbalanced/)
  assert.equal(parseRegister('# only a title\n').hasTable, false)
})

test('mergeRows never overwrites a filled cell and turns blanks into TODO(owner)', () => {
  const parsed = parseRegister(`${HEADER}\n${row('Stripe', 'Ali Reza', 'acct_REDACTED-BY-OWNER')}\n`)
  const rows = mergeRows(parsed.rows, scanSources(FIXTURE))
  const stripe = rows.find((r) => r.name === 'Stripe')
  assert.equal(stripe.cells[1], 'Ali Reza')
  assert.equal(stripe.cells[2], 'acct_REDACTED-BY-OWNER')
  assert.equal(stripe.cells[3], TODO)
  assert.ok(rows.some((r) => r.name === 'Twilio'), 'newly detected provider is appended')
  assert.ok(rows.some((r) => r.name === 'Open-Meteo / weather'))
})

test('missingProviders reports detected providers without a row, and coverage honours legacy combined rows', () => {
  const rows = parseRegister(`${HEADER}\n${row('Stripe')}\n${row('Jobber / Housecall Pro / ServiceTitan')}\n`).rows
  const detected = scanSources([...FIXTURE, file('jobber-sync', `Deno.env.get('JOBBER_CLIENT_ID')`)])
  assert.deepEqual(missingProviders(detected, rows).map((p) => p.slug).sort(), ['twilio', 'weather'])
  assert.equal(coverage(rows).get('jobber'), 'Jobber / Housecall Pro / ServiceTitan')
})

test('a blank legacy combined row is split; a filled one is kept as-is', () => {
  const blank = parseRegister(`${HEADER}\n${row('Jobber / Housecall Pro / ServiceTitan')}\n`).rows
  assert.deepEqual(mergeRows(blank, []).map((r) => r.name), ['Jobber', 'Housecall Pro', 'ServiceTitan'])
  const filled = parseRegister(`${HEADER}\n${row('Jobber / Housecall Pro / ServiceTitan', 'Sara')}\n`).rows
  assert.deepEqual(mergeRows(filled, []).map((r) => r.name), ['Jobber / Housecall Pro / ServiceTitan'])
})

test('render is idempotent and preserves hand-written text around the table', () => {
  const detected = scanSources(FIXTURE)
  const unclassified = unclassifiedHosts(FIXTURE)
  const original = `# Provider owner register\n\nHand-written intro.\n\n${HEADER}\n${row('Stripe', 'Ali')}\n\nHand-written footer.\n`
  const once = (() => {
    const p = parseRegister(original)
    return renderRegister(p, mergeRows(p.rows, detected), renderGenerated(detected, unclassified))
  })()
  const twice = (() => {
    const p = parseRegister(once)
    return renderRegister(p, mergeRows(p.rows, detected), renderGenerated(detected, unclassified))
  })()
  assert.equal(twice, once)
  assert.ok(once.includes('Hand-written intro.') && once.includes('Hand-written footer.'))
  assert.equal(once.split(BEGIN_MARK).length, 2)
  assert.equal(once.split(END_MARK).length, 2)
  assert.ok(once.includes('| Stripe | Ali |'))
})

test('todoCount counts blank and TODO owner cells only', () => {
  const rows = parseRegister(`${HEADER}\n${row('Stripe', 'Ali', TODO)}\n`).rows
  assert.equal(todoCount(rows), 6)
})
