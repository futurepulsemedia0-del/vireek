import { useEffect, useState } from 'react';
import { LIVE_COLORS, LOGO_COLORS } from './content';
import { channelsToHex } from './files';

function Swatch({ name, hex, note }: { name: string; hex: string; note?: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <li>
      <button type="button" onClick={() => void copy()} aria-label={`Copy ${name} ${hex}`} className="focus-ring block w-full rounded-surface text-start">
        <span className="block h-28 rounded-surface border border-border" style={{ backgroundColor: hex }} />
        <span className="mt-2 block font-semibold text-text-primary">{name}</span>
        <span aria-live="polite" className="block font-mono text-sm text-text-secondary">{copied ? 'Copied' : hex}</span>
      </button>
      {note && <p className="mt-1 text-sm text-text-secondary">{note}</p>}
    </li>
  );
}

/** Product colours come from the computed stylesheet, so they follow the active theme. */
export function LivePalette() {
  const [live, setLive] = useState<{ name: string; hex: string }[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    const read = () => {
      const styles = getComputedStyle(root);
      setLive(
        LIVE_COLORS.flatMap(({ token, name }) => {
          const hex = channelsToHex(styles.getPropertyValue(token));
          return hex ? [{ name, hex }] : [];
        }),
      );
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <h3 className="text-lg font-semibold text-text-primary">Logo</h3>
      <ul className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {LOGO_COLORS.map((c) => (
          <Swatch key={c.name} name={c.name} hex={c.hex} note={c.use} />
        ))}
      </ul>
      {live.length > 0 && (
        <>
          <h3 className="mt-10 text-lg font-semibold text-text-primary">Product</h3>
          <p className="text-sm text-text-secondary">What this page is using right now, in your current theme.</p>
          <ul className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
            {live.map((c) => (
              <Swatch key={c.name} name={c.name} hex={c.hex} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
