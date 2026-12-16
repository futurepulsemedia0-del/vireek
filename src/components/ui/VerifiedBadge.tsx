interface VerifiedBadgeProps {
  /** Pixel size of the seal. Scales with the surrounding text when omitted (1em). */
  size?: number;
  /** Accessible name. Keep it factual: this badge marks the founder, it is not a third-party verification. */
  label?: string;
  className?: string;
}

/**
 * Blue "seal + check" mark shown next to the founder's name.
 * Pure SVG (no network, no CLS). The colour is fixed on purpose so it reads the same in light and dark mode.
 */
export function VerifiedBadge({ size, label = 'Founder of Vireek', className = '' }: VerifiedBadgeProps) {
  const dim = size ? { width: size, height: size } : { width: '1em', height: '1em' };
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 24 24"
      {...dim}
      className={`inline-block shrink-0 align-[-0.12em] ${className}`}
    >
      <title>{label}</title>
      <path
        fill="#0A84FF"
        d="M12 1.6l2.3 1.7 2.8-.2 1.2 2.6 2.5 1.3-.2 2.8L22.4 12l-1.8 2.2.2 2.8-2.5 1.3-1.2 2.6-2.8-.2L12 22.4l-2.3-1.7-2.8.2-1.2-2.6-2.5-1.3.2-2.8L1.6 12l1.8-2.2-.2-2.8 2.5-1.3 1.2-2.6 2.8.2L12 1.6z"
      />
      <path
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7.6 12.4l3 3 5.8-6.2"
      />
    </svg>
  );
}
