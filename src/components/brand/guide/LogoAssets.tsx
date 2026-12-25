import { useState } from 'react';
import { LOGO_ASSETS, type LogoAsset } from './content';
import { downloadPng, pngSize, svgSource } from './files';

const ACTION = 'focus-ring inline-flex min-h-11 items-center text-sm text-text-primary underline underline-offset-4';

function AssetCard({ asset }: { asset: LogoAsset }) {
  const [status, setStatus] = useState('');
  const name = asset.file.split('/').pop()!.replace('.svg', '');

  const run = async (task: () => Promise<void>, done: string) => {
    setStatus('');
    try {
      await task();
      setStatus(done);
    } catch {
      setStatus('That did not work. Use the SVG download instead.');
    }
  };

  const savePng = () => {
    const size = pngSize(asset.width, asset.height, 2048);
    void run(() => downloadPng(asset.file, `${name}-2048.png`, size.width, size.height), 'PNG saved.');
  };

  return (
    <li>
      <div className="flex h-44 items-center justify-center rounded-surface border border-border px-6" style={{ backgroundColor: asset.ground }}>
        <img
          src={asset.file}
          alt={`Vireek ${asset.title.toLowerCase()}`}
          width={asset.display}
          height={Math.round((asset.display * asset.height) / asset.width)}
          className="h-auto max-w-full"
          loading="lazy"
        />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-text-primary">{asset.title}</h3>
      <p className="text-sm text-text-secondary">{asset.use}</p>
      <div className="flex flex-wrap gap-x-5">
        <a href={asset.file} download className={ACTION} aria-label={`Download ${asset.title} as SVG`}>SVG</a>
        <button type="button" className={ACTION} onClick={savePng} aria-label={`Download ${asset.title} as PNG`}>PNG</button>
        <button
          type="button"
          className={ACTION}
          aria-label={`Copy ${asset.title} SVG code`}
          onClick={() => void run(async () => navigator.clipboard.writeText(await svgSource(asset.file)), 'SVG code copied.')}
        >
          Copy code
        </button>
      </div>
      <p role="status" className="min-h-5 text-sm text-text-secondary">{status}</p>
    </li>
  );
}

export function LogoAssets() {
  return (
    <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2">
      {LOGO_ASSETS.map((asset) => (
        <AssetCard key={asset.id} asset={asset} />
      ))}
    </ul>
  );
}
