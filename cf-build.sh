#!/usr/bin/env bash
set -e

npm install --legacy-peer-deps

npm install --no-save --legacy-peer-deps --ignore-scripts \
  zod@3 @hookform/resolvers@3 react-hook-form yaml maplibre-gl web-vitals \
  libphonenumber-js @dnd-kit/core @google/model-viewer three@0.183.2 \
  @stripe/stripe-js @stripe/react-stripe-js @sentry/capacitor \
  @capacitor/core @capacitor/app @capacitor/camera @capacitor/filesystem \
  @capacitor/geolocation @capacitor/haptics @capacitor/network @capacitor/share \
  @capacitor/splash-screen @capacitor/status-bar @capacitor/text-zoom \
  @aparajita/capacitor-biometric-auth @aparajita/capacitor-secure-storage \
  @capacitor-community/bluetooth-le @capacitor-community/in-app-review \
  @capacitor-community/stripe-terminal @capacitor-firebase/messaging \
  @capacitor-mlkit/barcode-scanning @capawesome/capacitor-badge \
  @capgo/background-geolocation @capgo/capacitor-nfc

npm run tokens:build
export VITE_ENABLED_HOSTS="${VITE_ENABLED_HOSTS:-www,app,platform,security,billing,trust,legal,support,auth,accounts,console,developers,docs,integrations,marketplace,partners,sandbox,careers,academy,community,pay,api,hooks,files,mcp,go,portal}"
# Fonts: DM Sans, Newsreader and the signature handwriting fonts come from the @fontsource devDependencies
# (same step as local dev). Vireek Sans files are committed in public/fonts.
npm run fonts:sync

# Chromium for SEO prerender. If it cannot be installed, the build still ships the SPA shell.
npx playwright install chromium || echo "[cf-build] playwright chromium install failed - continuing without prerender"

CI=1 SEO_ASSERT_WARN_ONLY=1 NODE_OPTIONS=--max-old-space-size=6144 PRERENDER_OPTIONAL=1 npm run build
