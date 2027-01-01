// Support chat for VIREEK ONE. Rendered inside ConsoleShell, so only after staff sign-in:
// on /login the live chat could create an anonymous session that the console gate would pick up.
import { Suspense, type MouseEvent } from 'react';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { WidgetBoundary } from '@/components/system/WidgetBoundary';
import { PUBLIC_HOST } from '@/lib/hosts';

const SupportAgent = lazy(() => import('@/components/support/SupportAgent').then((m) => ({ default: m.SupportAgent })));
const LiveChatWidget = lazy(() => import('@/components/LiveChatWidget').then((m) => ({ default: m.LiveChatWidget })));

/** Site links inside the widgets (/help, /status, ...) do not exist on the console: open them on the public site. */
function openOnPublicSite(e: MouseEvent<HTMLDivElement>) {
  const href = (e.target as HTMLElement).closest('a')?.getAttribute('href');
  if (!href?.startsWith('/') || href.startsWith('//')) return;
  e.preventDefault();
  e.stopPropagation();
  window.open(`https://${PUBLIC_HOST}${href}`, '_blank', 'noopener,noreferrer');
}

export function ConsoleSupport() {
  return (
    <div onClickCapture={openOnPublicSite}>
      <WidgetBoundary>
        <Suspense fallback={null}>
          <LiveChatWidget staffConsole />
        </Suspense>
      </WidgetBoundary>
      <WidgetBoundary>
        <Suspense fallback={null}>
          <SupportAgent staffConsole />
        </Suspense>
      </WidgetBoundary>
    </div>
  );
}
