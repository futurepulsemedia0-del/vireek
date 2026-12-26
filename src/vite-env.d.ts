/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GA4_MEASUREMENT_ID?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_APP_HOSTS?: string;
  /** Optional hosts that are live, e.g. "app". Must match the Worker's ENABLED_HOSTS. */
  readonly VITE_ENABLED_HOSTS?: string;
  /** "302" or "301" once signed-in routes move to app.vireek.com. Must match the Worker's APP_REDIRECT. */
  readonly VITE_APP_REDIRECT?: string;
  /** Domain for customer pages. No default. See docs/SITES_DOMAIN.md. */
  readonly VITE_SITES_HOST?: string;
  readonly VITE_SITES_MOVE_BOOKING?: string;  readonly VITE_LANDING_CNAME_TARGET?: string;
  readonly VITE_MAP_STYLE_URL?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
