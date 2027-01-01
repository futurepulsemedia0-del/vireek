#!/usr/bin/env bash
set -e

npm ci --legacy-peer-deps

npm run tokens:build
export VITE_ENABLED_HOSTS="${VITE_ENABLED_HOSTS:-www,app,platform,security,billing,trust,legal,support,auth,accounts,console,developers,docs,integrations,marketplace,partners,sandbox,careers,academy,community,pay,api,hooks,files,mcp,go,portal}"
# Fonts: DM Sans, Newsreader and the signature handwriting fonts come from the @fontsource devDependencies
# (same step as local dev). Vireek Sans files are committed in public/fonts.
npm run fonts:sync

# Chromium for SEO prerender. If it cannot be installed, the build still ships the SPA shell.
npx playwright install chromium || echo "[cf-build] playwright chromium install failed - continuing without prerender"

CI=1 SEO_ASSERT_WARN_ONLY=1 NODE_OPTIONS=--max-old-space-size=6144 PRERENDER_OPTIONAL=1 npm run build
