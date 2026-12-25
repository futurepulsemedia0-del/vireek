import type { CSSProperties } from 'react';
import { X } from 'lucide-react';
import { INK, MISUSE, PAPER } from './content';

const STYLE: Record<string, CSSProperties> = {
  recolor: { filter: 'invert(38%) sepia(90%) saturate(2000%) hue-rotate(190deg)' },
  stretch: { transform: 'scale(0.75, 2)' },
  rotate: { transform: 'rotate(-18deg)' },
  effect: { filter: 'drop-shadow(5px 7px 3px rgba(0,0,0,0.45))' }, // color-ok: logo artwork colour
};

const BUSY = 'repeating-linear-gradient(105deg, #C9A27A 0 16px, #5E7F86 16px 30px, #D97757 30px 40px, #E8D9BD 40px 58px)'; // color-ok: illustrates a busy background

export function Misuse() {
  return (
    <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3">
      {MISUSE.map(({ kind, text }) => (
        <li key={kind}>
          <div
            aria-hidden="true"
            className="relative flex h-36 items-center justify-center overflow-hidden rounded-surface border border-border"
            style={{ background: kind === 'busy' ? BUSY : PAPER }}
          >
            {kind === 'retype' ? (
              <span style={{ color: INK, fontFamily: 'cursive' }} className="text-2xl">Vireek</span>
            ) : (
              <img src="/brand/vireek-wordmark-color.svg" alt="" width={120} height={26} style={STYLE[kind]} />
            )}
            <span className="absolute end-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-danger text-on-danger">
              <X size={14} />
            </span>
          </div>
          <p className="mt-2 text-sm text-text-secondary">{text}</p>
        </li>
      ))}
    </ul>
  );
}
