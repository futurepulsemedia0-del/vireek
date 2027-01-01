// src/lib/supportAgent/visibility.ts
//
// The one place that decides which pages show the Vireek Support button.
// It is an allow-list: a new page stays clean until somebody adds it here on purpose.

import { SUPPORT_HOST } from '@/lib/hosts';
import { isPaymentSurface } from '@/lib/payHost';
import { isPortalSurface } from '@/lib/portalHost';

/** These pages only, not their sub-paths. */
const PAGES: ReadonlySet<string> = new Set([
  '/',
  // buying questions
  '/pricing', '/demo', '/contact', '/contact-sales', '/calculator', '/roi',
  '/platform', '/enterprise', '/services', '/solutions',
  // trouble signing in or getting started
  '/login', '/signup', '/forgot-password', '/reset-password', '/mfa', '/sso-login',
  // help and reliability
  '/faq', '/search', '/status', '/security', '/download', '/system-requirements',
]);

/** These pages and everything under them. */
const SECTIONS = [
  '/help', '/docs', '/developers', '/features', '/integrations', '/trust',
  '/compare', '/alternatives', '/switch', '/industries', '/use-cases',
] as const;

export function isSupportAgentVisible(pathname: string, hostname = ''): boolean {
  // Invoice and customer-portal URLs carry a private token: never put diagnostics or chat on them.
  if (isPaymentSurface(pathname) || isPortalSurface(pathname)) return false;
  // support.vireek.com exists for exactly this.
  if (hostname.toLowerCase() === SUPPORT_HOST) return true;
  const path = pathname.replace(/\/+$/, '') || '/';
  return PAGES.has(path) || SECTIONS.some((s) => path === s || path.startsWith(`${s}/`));
}
