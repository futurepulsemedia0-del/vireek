/** Decorative geometric grid (brand "Module" style). Colours come from the brand tokens only. */
const teal = 'rgb(var(--accent-text))';
const ink = 'rgb(var(--text-primary))';
const soft = 'rgb(var(--border-default))';
const paper = 'rgb(var(--bg-primary))';

const BLOCKS = [
  { area: '1 / 1 / 3 / 3', fill: teal, dot: { size: '62%', color: paper } },
  { area: '1 / 3 / 2 / 4', fill: ink },
  { area: '2 / 3 / 3 / 4', fill: teal },
  { area: '1 / 4 / 3 / 5', fill: `linear-gradient(${soft} 50%, ${ink} 50%)` },
  { area: '3 / 1 / 4 / 2', fill: ink },
  { area: '3 / 2 / 4 / 4', fill: soft, dot: { size: '33%', color: ink } },
  { area: '3 / 4 / 4 / 5', fill: teal },
];

export function ModuleArt({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      dir="ltr"
      className={`grid aspect-[482/363] w-full grid-cols-4 grid-rows-3 gap-[2.1%] ${className}`}
    >
      {BLOCKS.map((b) => (
        <div key={b.area} className="flex min-h-0 items-center justify-center" style={{ gridArea: b.area, background: b.fill }}>
          {b.dot && <span className="block aspect-square rounded-full" style={{ width: b.dot.size, background: b.dot.color }} />}
        </div>
      ))}
    </div>
  );
}
