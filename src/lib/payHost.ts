// Browser-side view of pay.vireek.com.
import { APP_HOST, PUBLIC_HOST, WWW_HOST, parseEnabledHosts, type OptionalHostId } from '@/lib/hosts';
import { PAY_HOSTNAME, isPaymentPath } from '@/lib/payRoutes';

export type PayMode = 'on-pay' | 'redirect' | 'off';

/**
 * 'on-pay' depends on the hostname alone, not on the build flag: once DNS serves this bundle on pay.vireek.com
 * a customer's link has to work even if VITE_ENABLED_HOSTS was forgotten. Only moving people away from
 * vireek.com is behind the flag.
 */
export function payMode(hostname: string, enabled: ReadonlySet<OptionalHostId>): PayMode {
  const name = hostname.toLowerCase();
  if (name === PAY_HOSTNAME) return 'on-pay';
  if (enabled.has('pay') && (name === PUBLIC_HOST || name === WWW_HOST || name === APP_HOST)) return 'redirect';
  return 'off';
}

export const currentPayMode = (): PayMode =>
  typeof window === 'undefined'
    ? 'off'
    : payMode(window.location.hostname, parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined));

export const isPayHost = (): boolean => typeof window !== 'undefined' && window.location.hostname.toLowerCase() === PAY_HOSTNAME;

/** Chat, support diagnostics and analytics stay off these: the URL itself is the key to the invoice. */
export const isPaymentSurface = (pathname: string): boolean => isPayHost() || isPaymentPath(pathname);
