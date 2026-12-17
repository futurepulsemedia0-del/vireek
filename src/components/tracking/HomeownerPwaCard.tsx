import { useEffect, useState, useSyncExternalStore } from 'react';
import { BellRing, Check, Share, SquarePlus } from 'lucide-react';
import {
  getInstallState,
  promptInstall,
  subscribeInstallState,
} from '@/lib/pwa/installPrompt';
import {
  canUseWebPush,
  rememberTrackedJob,
  subscribeHomeownerPush,
  applyHomeownerManifest,
  type HomeownerPushResult,
} from '@/lib/homeowner/homeownerPwa';

const TERMINAL = new Set(['completed', 'cancelled', 'no_show']);

const PUSH_ERRORS: Record<Exclude<HomeownerPushResult, { ok: true }>['reason'], string> = {
  unsupported: "This browser can't send notifications. Add this page to your Home Screen and try again.",
  denied: 'Notifications are blocked for this site. You can allow them in your browser settings.',
  not_available: 'Notifications are not available for this visit.',
  job_closed: 'This visit is already finished, so there is nothing left to notify you about.',
  too_many_devices: 'Too many devices are already following this visit.',
  failed: "We couldn't turn notifications on. Please try again.",
};

export function HomeownerPwaCard({ token, jobStatus }: { token: string; jobStatus: string }) {
  const install = useSyncExternalStore(subscribeInstallState, getInstallState, getInstallState);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const [pushState, setPushState] = useState<'idle' | 'busy' | 'on'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const finished = TERMINAL.has(jobStatus);

  // While this page is open, "Add to Home Screen" must install the homeowner app, not the dashboard.
  useEffect(() => applyHomeownerManifest(), []);
  useEffect(() => {
    if (!finished) rememberTrackedJob(token);
  }, [token, finished]);

  if (finished) return null;

  const onInstall = async () => {
    if (install.canPrompt) {
      await promptInstall();
    } else if (install.ios) {
      setShowIosSteps((v) => !v);
    }
  };

  const onNotify = async () => {
    setPushState('busy');
    setMessage(null);
    const result = await subscribeHomeownerPush(token);
    if (result.ok) {
      setPushState('on');
      setMessage("You're all set. We'll notify you when your technician is on the way.");
    } else {
      setPushState('idle');
      setMessage(PUSH_ERRORS[result.reason]);
    }
  };

  // iOS delivers web push only to an installed web app, so installing comes first there.
  const iosNeedsInstall = install.ios && !install.installed;
  const showInstall = !install.installed && (install.canPrompt || install.ios);
  const showNotify = canUseWebPush() && !iosNeedsInstall;

  if (!showInstall && !showNotify && !message) return null;

  return (
    <section
      aria-label="Keep this appointment handy"
      className="mt-4 rounded-2xl border border-border bg-bg-secondary p-5 shadow-card dark:shadow-card-dark print:hidden"
    >
      <h2 className="text-sm font-semibold text-text-primary">Keep this appointment handy</h2>
      <p className="mt-1 text-xs leading-relaxed text-text-secondary">
        Put it on your Home Screen to see your technician&apos;s arrival time at a glance
        {showNotify ? ', and get a notification when they are on the way.' : '.'}
      </p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {showInstall && (
          <button
            type="button"
            onClick={() => void onInstall()}
            aria-expanded={install.ios && !install.canPrompt ? showIosSteps : undefined}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <SquarePlus size={16} aria-hidden="true" /> Add to Home Screen
          </button>
        )}
        {showNotify && (
          <button
            type="button"
            onClick={() => void onNotify()}
            disabled={pushState !== 'idle'}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
          >
            {pushState === 'on' ? <Check size={16} aria-hidden="true" /> : <BellRing size={16} aria-hidden="true" />}
            {pushState === 'on' ? 'Notifications on' : pushState === 'busy' ? 'Turning on…' : 'Notify me'}
          </button>
        )}
      </div>

      {showIosSteps && install.ios && (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-text-secondary">
          <li>
            Tap the Share button <Share size={12} className="inline align-text-bottom" aria-hidden="true" /> in Safari.
          </li>
          <li>Choose &ldquo;Add to Home Screen&rdquo;, then tap Add.</li>
          <li>Open it from your Home Screen to turn on notifications.</li>
        </ol>
      )}

      {iosNeedsInstall && !showIosSteps && (
        <p className="mt-3 text-xs text-text-secondary">On iPhone and iPad, notifications need the Home Screen version.</p>
      )}

      <p role="status" aria-live="polite" className="mt-3 text-xs text-text-secondary">
        {message}
      </p>
    </section>
  );
}
