// scripts/lib/providerCatalog.mjs
//
// Single list of third-party providers recognised in the source tree. Shared by
//   scripts/gen-provider-docs.mjs                      (docs/integrations/providers/<slug>.md)
//   scripts/integrations/provider-register.mjs         (docs/integrations/providers/OWNER_REGISTER.md)
// so the two can never disagree about what counts as "a provider used in code".
//
// Row = [display name, slug, code-text pattern, env-var-name pattern, API-host pattern]. Order = display order.
// Patterns must not use the /g flag (they are reused with .test()).

export const PROVIDERS = [
  ['Stripe', 'stripe', /stripe/i, /^STRIPE_/, /stripe\.com$/],
  ['Twilio', 'twilio', /twilio/i, /^TWILIO_/, /twilio\.com$/],
  ['Vapi', 'vapi', /\bvapi\b/i, /^VAPI_/, /vapi\.ai$/],
  ['Telnyx', 'telnyx', /telnyx/i, /^TELNYX_/, /telnyx\.com$/],
  ['Resend', 'resend', /resend/i, /^RESEND_/, /resend\.com$/],
  ['OpenAI', 'openai', /openai/i, /^OPENAI_/, /openai\.com$/],
  ['Anthropic', 'anthropic', /anthropic/i, /^ANTHROPIC_/, /anthropic\.com$/],
  ['Google Gemini / AI', 'gemini', /gemini|generativelanguage/i, /^(GEMINI_|GOOGLE_AI_)/, /generativelanguage\.googleapis\.com$/],
  ['ElevenLabs', 'elevenlabs', /elevenlabs/i, /^ELEVENLABS_/, /elevenlabs\.io$/],
  ['Deepgram', 'deepgram', /deepgram/i, /^DEEPGRAM_/, /deepgram\.com$/],
  ['Google (Calendar, Business Profile, Ads, Maps)', 'google', /googleapis|google[-_ ]?(calendar|ads|business|maps)|gbp/i, /^(GOOGLE_|GBP_)/, /google(apis)?\.com$/],
  ['Microsoft (Graph, Teams, Calendar)', 'microsoft', /microsoft|graph\.microsoft/i, /^(MICROSOFT_|MS_|TEAMS_|AZURE_)/, /microsoft(online)?\.com$/],
  ['QuickBooks Online', 'quickbooks', /quickbooks|\bqbo\b/i, /^(QBO_|QUICKBOOKS_|INTUIT_)/, /intuit\.com$/],
  ['Xero', 'xero', /\bxero\b/i, /^XERO_/, /xero\.com$/],
  ['Sage Intacct', 'intacct', /intacct/i, /^INTACCT_/, /intacct\.com$/],
  ['NetSuite', 'netsuite', /netsuite/i, /^(NS_|NETSUITE_)/, /netsuite\.com$/],
  ['Plaid', 'plaid', /plaid/i, /^PLAID_/, /plaid\.com$/],
  ['Gusto / payroll connectors', 'payroll', /gusto|payroll[-_]?connector/i, /^(GUSTO_|PAYROLL_)/, /gusto\.com$/],
  ['Checkr', 'checkr', /checkr/i, /^CHECKR_/, /checkr\.com$/],
  ['Jobber', 'jobber', /jobber/i, /^JOBBER_/, /getjobber\.com$/],
  ['Housecall Pro', 'housecall-pro', /housecall/i, /^(HCP_|HOUSECALL)/, /housecallpro\.com$/],
  ['ServiceTitan', 'servicetitan', /servicetitan/i, /^(SERVICETITAN_|ST_)/, /servicetitan\.io$/],
  ['HubSpot', 'hubspot', /hubspot/i, /^HUBSPOT_/, /hubapi\.com$|hubspot\.com$/],
  ['Slack', 'slack', /slack/i, /^SLACK_/, /slack\.com$/],
  ['Meta (WhatsApp, Messenger, Facebook)', 'meta', /whatsapp|messenger|graph\.facebook/i, /^(META_|WHATSAPP_|FACEBOOK_|FB_)/, /facebook\.com$/],
  ['Telegram', 'telegram', /telegram/i, /^TELEGRAM_/, /telegram\.org$/],
  ['Zapier', 'zapier', /zapier/i, /^ZAPIER_/, /zapier\.com$/],
  ['TaxJar', 'taxjar', /taxjar/i, /^TAXJAR_/, /taxjar\.com$/],
  ['Cloudflare', 'cloudflare', /cloudflare/i, /^(CLOUDFLARE_|CF_)/, /cloudflare\.com$/],
  ['Daily.co', 'daily', /daily\.co|DAILY_API/i, /^DAILY_/, /daily\.co$/],
  ['Apple Push (APNs) / Firebase (FCM)', 'push', /apns|fcm|firebase/i, /^(APNS_|FCM_|FIREBASE_)/, /googleapis\.com$|apple\.com$/],
  ['Open-Meteo / weather', 'weather', /open-meteo|openweather/i, /^(OPENWEATHER_|WEATHER_)/, /open-meteo\.com$|openweathermap\.org$/],
]
