import type { ShowcaseArtKind } from '@/lib/about/aboutContent';

const WAVE = [18, 34, 60, 92, 70, 44, 80, 118, 86, 52, 96, 64, 38, 72, 48, 26, 16];

/** Original line drawings. Colours come from theme tokens so dark and high-contrast modes work. */
export function ShowcaseArt({ kind }: { kind: ShowcaseArtKind }) {
  if (kind === 'founder') {
    return (
      <img
        src="/founder-studio-800.webp"
        srcSet="/founder-studio-320.webp 320w, /founder-studio-800.webp 800w"
        sizes="(min-width: 1024px) 360px, 100vw"
        width={800}
        height={1000}
        loading="lazy"
        decoding="async"
        alt="Ali Sina Moradi, founder and CEO of Vireek"
        className="h-full w-full object-cover"
      />
    );
  }

  return (
    <svg viewBox="0 0 360 440" aria-hidden="true" focusable="false" className="h-full w-full bg-bg-secondary text-text-primary">
      {kind === 'answer' &&
        WAVE.map((h, i) => (
          <rect key={i} x={28 + i * 18} y={220 - h} width={8} height={h * 2} rx={4} fill={i < 10 ? 'rgb(var(--accent))' : 'currentColor'} />
        ))}
      {kind === 'route' && (
        <g fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M180 100V190M180 190C180 250 80 240 80 310M180 190C180 250 280 240 280 310" />
          <circle cx={180} cy={80} r={22} fill="currentColor" />
          <circle cx={80} cy={336} r={26} stroke="rgb(var(--accent))" strokeWidth={6} />
          <circle cx={280} cy={336} r={26} />
        </g>
      )}
      {kind === 'follow' &&
        [96, 184, 272].map((y, i) => (
          <g key={y} fill="none" stroke="currentColor" strokeWidth={2}>
            <rect x={48} y={y} width={264} height={68} rx={10} />
            <path d={`M70 ${y + 34}l10 10 18-20`} stroke="rgb(var(--accent))" strokeWidth={4} />
            <path d={`M124 ${y + 26}h${150 - i * 24}M124 ${y + 44}h${96 + i * 18}`} />
          </g>
        ))}
    </svg>
  );
}
