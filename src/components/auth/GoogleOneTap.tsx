import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { isNative } from '@/lib/native/platform';
import { registerTrustedDevice } from '@/lib/deviceTrust';
import { consumePostAuthRedirect } from '@/lib/inviteRedirect';
import {
  IDLE_DELAY_MS,
  cancelOneTap,
  createNonce,
  isDismissedRecently,
  markDismissed,
  oneTapModeFor,
  showOneTap,
} from '@/lib/googleOneTap';
import { APEX_REDIRECT_ON, ENABLED_HOSTS } from '@/lib/appOrigin';
import { isApexHost } from '@/lib/hosts';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const IDLE_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'] as const;

/**
 * Google One Tap. Mounted once inside the router.
 *  - /login, /signup: prompt right away.
 *  - /, /pricing: prompt after IDLE_DELAY_MS without activity (once per page load).
 * Renders nothing; never shows when signed in, on native apps, or without a client id.
 */
export function GoogleOneTap() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const { toast } = useToast();
  const promptedOnIdleRoute = useRef(false);

  useEffect(() => {
    if (!CLIENT_ID || loading || session || isNative()) return;
    // Once signed-in routes live on app.vireek.com, a session created on vireek.com would be of no use.
    if (APEX_REDIRECT_ON && ENABLED_HOSTS.has('app') && isApexHost(window.location.hostname)) return;
    const mode = oneTapModeFor(pathname);
    if (mode === 'off') return;
    if (mode === 'idle' && (promptedOnIdleRoute.current || isDismissedRecently())) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      if (mode === 'idle') promptedOnIdleRoute.current = true;
      try {
        const nonce = await createNonce();
        if (cancelled) return;
        await showOneTap({
          clientId: CLIENT_ID,
          nonce,
          onDismissed: markDismissed,
          onCredential: async (token, rawNonce) => {
            const { error } = await supabase.auth.signInWithIdToken({
              provider: 'google',
              token,
              nonce: rawNonce,
            });
            if (error) {
              toast('Google sign-in failed. Please try again or use email.', 'error');
              return;
            }
            registerTrustedDevice().catch(() => {});
            navigate(consumePostAuthRedirect(), { replace: true });
          },
        });
      } catch {
        // Script blocked (ad-blocker/CSP/offline): the normal sign-in form still works.
      }
    };

    if (mode === 'immediate') {
      timer = setTimeout(run, 300);
      return () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
        cancelOneTap();
      };
    }

    // Idle mode: any activity restarts the countdown.
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        IDLE_EVENTS.forEach((e) => window.removeEventListener(e, arm));
        void run();
      }, IDLE_DELAY_MS);
    };
    IDLE_EVENTS.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      IDLE_EVENTS.forEach((e) => window.removeEventListener(e, arm));
      cancelOneTap();
    };
  }, [pathname, session, loading, navigate, toast]);

  return null;
}
