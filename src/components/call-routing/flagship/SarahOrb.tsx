/** Five-bar status mark. The bar silhouette differs per state, so it does not rely on colour. */
const BARS = {
  idle: [0.3, 0.5, 0.6, 0.5, 0.3],
  speaking: [0.4, 0.7, 1, 0.7, 0.4],
  handoff: [0.85, 0.7, 0.55, 0.4, 0.25],
  emergency: [0.8, 0.8, 0.8, 0.8, 0.8],
} as const;

export type OrbState = keyof typeof BARS;

export function SarahOrb({ state, label, size = 40 }: { state: OrbState; label: string; size?: number }) {
  const urgent = state === 'emergency';
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={label} className="shrink-0">
      <circle cx="20" cy="20" r={urgent ? 18 : 19} fill="none" strokeWidth={urgent ? 3 : 1.5} className={urgent ? 'stroke-danger' : 'stroke-border'} />
      {BARS[state].map((v, i) => (
        <rect key={i} x={9 + i * 5.5} y={20 - v * 12} width="3.5" height={v * 24} rx="1.75" className={urgent ? 'fill-danger' : 'fill-accent'} />
      ))}
    </svg>
  );
}
