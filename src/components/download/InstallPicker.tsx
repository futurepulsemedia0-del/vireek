import { useEffect, useState, type KeyboardEvent } from 'react';
import QRCode from 'qrcode';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { getStoreLinks } from '@/lib/appLinks';
import { DEVICES, DOWNLOAD_URL, type DeviceId } from '@/lib/downloadPageContent';

function detectDevice(ua: string): DeviceId {
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  if (/mac os/i.test(ua)) return 'mac';
  return 'desktop';
}

export function InstallPicker() {
  const [device, setDevice] = useState<DeviceId>(() => detectDevice(navigator.userAgent));
  const [qr, setQr] = useState('');
  const { installed, canPrompt, install } = usePwaInstall();
  const current = DEVICES.find((d) => d.id === device) ?? DEVICES[0];

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(DOWNLOAD_URL, { width: 320, margin: 2 })
      .then((url) => alive && setQr(url))
      .catch(() => alive && setQr(''));
    return () => {
      alive = false;
    };
  }, []);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = DEVICES.findIndex((d) => d.id === device);
    const next = DEVICES[(i + step + DEVICES.length) % DEVICES.length].id;
    setDevice(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <>
      <div role="tablist" aria-label="Your device" onKeyDown={onKey} className="mb-5 flex flex-wrap gap-2">
        {DEVICES.map((d) => (
          <button key={d.id} id={`tab-${d.id}`} type="button" role="tab" aria-selected={d.id === device} aria-controls="install-panel" tabIndex={d.id === device ? 0 : -1} onClick={() => setDevice(d.id)}
            className={`focus-ring min-h-11 rounded-full border px-5 text-sm font-semibold transition-colors ${d.id === device ? 'border-accent bg-accent text-on-accent' : 'border-border bg-bg-secondary text-text-primary hover:border-accent'}`}>
            {d.label}
          </button>
        ))}
      </div>
      <div id="install-panel" role="tabpanel" aria-labelledby={`tab-${device}`} className="grid gap-10 rounded-3xl border border-border bg-bg-secondary p-6 md:grid-cols-[1.4fr_1fr] md:p-10">
        <div>
          <ol className="list-decimal pl-5 text-text-primary">
            {current.steps.map((s) => (
              <li key={s} className="border-b border-border py-3 pl-2">{s}</li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-3">
            {installed && <p role="status" className="text-text-secondary">Vireek is installed on this device.</p>}
            {!installed && canPrompt && (
              <button type="button" onClick={() => void install()} className="focus-ring min-h-11 rounded-full bg-accent px-6 text-sm font-semibold text-on-accent">Install now</button>
            )}
            {getStoreLinks().map((l) => (
              <a key={l.id} href={l.href} target="_blank" rel="noopener noreferrer" className="focus-ring inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-text-primary">{l.label}</a>
            ))}
          </div>
        </div>
        <figure className="text-center">
          {qr && <img src={qr} alt="QR code that opens the Vireek download page" width={180} height={180} loading="lazy" decoding="async" className="mx-auto rounded-xl" />}
          <figcaption className="mt-3 text-sm text-text-secondary">Scan to open this page on your phone.</figcaption>
        </figure>
      </div>
    </>
  );
}
