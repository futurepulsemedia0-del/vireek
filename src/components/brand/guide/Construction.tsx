/**
 * Drawn from the wordmark file's own units: it is 560 wide, its cap line is y=10 and its
 * baseline y=130, so the V is 120 tall and the clear-space unit x is 60.
 */
const X = 60;
const GUIDE = { stroke: 'rgb(var(--accent))', strokeWidth: 2, strokeDasharray: '8 6' } as const;
const WORDMARK = { href: '/brand/vireek-wordmark-color.svg', x: 0, y: 10, width: 560, height: 120 } as const;

export function Construction() {
  return (
    <div className="grid gap-5">
      <figure>
        <div className="rounded-surface border border-border bg-[#FAF9F5] p-6"> {/* color-ok: logo artwork ground */}
          <svg viewBox="-20 -10 600 160" className="h-auto w-full" role="img" aria-label="Wordmark with cap line, middle line and baseline">
            <image {...WORDMARK} />
            {[10, 70, 130].map((y) => (
              <line key={y} x1={-20} x2={580} y1={y} y2={y} {...GUIDE} />
            ))}
          </svg>
        </div>
        <figcaption className="mt-2 text-sm text-text-secondary">Cap line, middle line and baseline</figcaption>
      </figure>
      <figure>
        <div className="rounded-surface border border-border bg-[#FAF9F5] p-6"> {/* color-ok: logo artwork ground */}
          <svg viewBox={`${-X - 2} ${10 - X - 2} ${560 + X * 2 + 4} ${120 + X * 2 + 4}`} className="h-auto w-full" role="img" aria-label="Clear space of x on all four sides">
            <image {...WORDMARK} />
            <rect x={-X} y={10 - X} width={560 + X * 2} height={120 + X * 2} fill="none" {...GUIDE} />
            {[
              [250, 10 - X],
              [250, 130],
              [-X, 40],
              [560, 40],
            ].map(([x, y]) => (
              <g key={`${x}-${y}`}>
                <rect x={x} y={y} width={X} height={X} fill="rgb(var(--accent))" fillOpacity={0.14} />
                <text x={x + X / 2} y={y + X / 2 + 10} textAnchor="middle" fontSize={30} fill="#141413">x</text> {/* color-ok: on the fixed light ground */}
              </g>
            ))}
          </svg>
        </div>
        <figcaption className="mt-2 text-sm text-text-secondary">Clear space</figcaption>
      </figure>
    </div>
  );
}
