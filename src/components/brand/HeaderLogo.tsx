import { useSyncExternalStore } from 'react';
import './headerLogo.css';

/* Laptop and desktop only: wide AND driven by a mouse/trackpad, so a landscape tablet does not count. */
const DESKTOP = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';

const hasMedia = () => typeof window.matchMedia === 'function';
const read = () => (hasMedia() ? window.matchMedia(DESKTOP).matches : true);
const subscribe = (onChange: () => void) => {
  if (!hasMedia()) return () => {};
  const mq = window.matchMedia(DESKTOP);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
};

/**
 * Header logo. Desktop: full VIREEK wordmark that folds into the mirrored-E mark when `compact`.
 * Phones and tablets: always the mark, never the name. Colour follows the surrounding text colour.
 */
export function HeaderLogo({ compact = false, className = 'text-text-primary' }: { compact?: boolean; className?: string }) {
  const desktop = useSyncExternalStore(subscribe, read, () => true);
  const collapsed = !desktop || compact;
  return (
    // The slot keeps the full width on desktop so the menu never shifts while the logo folds.
    <span className={`block ${desktop ? '' : 'vk-hl-touch '}${className}`} dir="ltr" style={{ width: desktop ? 99 : 34 }}>
      <span className={collapsed ? 'vk-hl is-compact' : 'vk-hl'}>
        {/* One HTML layer per moving part: the browser can then animate them on the GPU, off the main thread. */}
        <span className="x">
          <svg viewBox="0 0 521 116" aria-hidden="true" focusable="false">
            <path d="M0 0h28l22 82L72 0h28L64 116H36Z" />
            <path d="M108 0h25v116h-25Z" />
            <path fillRule="evenodd" d="M150 0h47A37 37 0 0 1 204.1 73.3L237 116h-29l-32-42h-1v42h-25ZM175 22v30h22a15 15 0 0 0 0-30Z" />
          </svg>
        </span>
        <span className="m">
          <svg viewBox="0 0 521 116" aria-hidden="true" focusable="false">
            <path d="M250 0h74v116h-74V94h49V69h-42V47h42V22h-49Z" />
            <path d="M339 0h74v22h-49v25h42v22h-42v25h49v22h-74Z" />
          </svg>
        </span>
        <span className="x">
          <svg viewBox="0 0 521 116" aria-hidden="true" focusable="false">
            <path d="M430 0h25v46l33-46h31l-42 55 44 61h-31l-35-46v46h-25Z" />
          </svg>
        </span>
      </span>
    </span>
  );
}
