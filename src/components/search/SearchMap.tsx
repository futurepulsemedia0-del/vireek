// src/components/search/SearchMap.tsx
// Decorative map of cover pictures. The result list beside it is the accessible way in.
import { useEffect, useRef, useState } from 'react';
import { assetUrl } from '@/lib/assetUrl';
import { hashText, pickCover } from '@/lib/searchCovers';
import type { SiteEntry } from '@/lib/siteSearch';

export const entryKey = (e: SiteEntry) => `${e.href}|${e.title}`;

interface Tile {
  entry: SiteEntry;
  img: HTMLImageElement;
  seed: number;
  x: number; y: number; s: number; o: number;
  tx: number; ty: number; ts: number; to: number;
  angle: number; speed: number; px: number; py: number;
}

interface Props {
  entries: readonly SiteEntry[];
  uploads: readonly string[];
  /** null = no search: show everything in rings. */
  active: ReadonlySet<string> | null;
  highlight: string | null;
  onPick: (entry: SiteEntry) => void;
}

const RATIOS = [0.74, 1, 1.34, 0.82, 1.2];

export function SearchMap({ entries, uploads, active, highlight, onPick }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tiles = useRef<Tile[]>([]);
  const state = useRef({ active, highlight, hover: null as Tile | null, moving: true, relayout: () => {} });
  const [moving, setMoving] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [tip, setTip] = useState<{ title: string; src: string; x: number; y: number } | null>(null);

  useEffect(() => {
    const cache = new Map<string, HTMLImageElement>();
    tiles.current = entries.map((entry) => {
      const { src, fallback } = pickCover(entry, uploads);
      const url = src === fallback ? fallback : assetUrl(src);
      let img = cache.get(url);
      if (!img) {
        const created = new Image();
        created.decoding = 'async';
        created.onerror = () => {
          created.onerror = null;
          created.src = fallback;
        };
        created.src = url;
        cache.set(url, (img = created));
      }
      return { entry, img, seed: hashText(entryKey(entry)), x: 0, y: 0, s: 0, o: 0, tx: 0, ty: 0, ts: 0, to: 0, angle: 0, speed: 0, px: 0, py: 0 };
    });
    // Mix the page types around the rings.
    tiles.current.sort((a, b) => a.seed - b.seed);
    state.current.relayout();
  }, [entries, uploads]);

  useEffect(() => {
    state.current.active = active;
    state.current.relayout();
  }, [active]);

  useEffect(() => {
    state.current.highlight = highlight;
    state.current.moving = moving;
  }, [highlight, moving]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = performance.now();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const layout = () => {
      const R = Math.max(40, Math.min(width, height) / 2 - 28);
      const cx = width / 2;
      const cy = height / 2;
      for (const t of tiles.current) {
        if (t.s) [t.x, t.y] = [t.px, t.py];
        else [t.x, t.y] = [cx, cy];
        t.angle = 0;
      }
      const { active: on } = state.current;
      if (!on) {
        const size = Math.min(25, R / 9);
        let k = 0;
        for (let ring = 1; k < tiles.current.length; ring++) {
          const radius = R * (0.22 + ring * 0.155);
          const count = Math.min(Math.max(1, Math.floor((radius * Math.PI * 2) / (size * 1.25))), tiles.current.length - k);
          for (let j = 0; j < count; j++) {
            const a = (j / count) * Math.PI * 2 + ring * 0.4;
            Object.assign(tiles.current[k++]!, { tx: cx + Math.cos(a) * radius, ty: cy + Math.sin(a) * radius, ts: size, to: 1, speed: ring % 2 ? 0.024 : -0.024 });
          }
        }
        return;
      }
      const total = tiles.current.filter((t) => on.has(entryKey(t.entry))).length;
      const size = Math.max(22, Math.min(76, (R * 1.15) / Math.sqrt(total || 1)));
      let k = 0;
      for (const t of tiles.current) {
        if (on.has(entryKey(t.entry))) {
          const a = k * 2.39996;
          const r = R * Math.sqrt((k++ + 0.6) / total);
          Object.assign(t, { tx: cx + Math.cos(a) * r, ty: cy + Math.sin(a) * r, ts: size, to: 1, speed: 0.018 });
        } else {
          Object.assign(t, { tx: t.x, ty: t.y, ts: 5, to: 0.12, speed: -0.012 });
        }
      }
    };
    state.current.relayout = layout;

    const draw = (now: number) => {
      const dt = Math.min(now - last, 50) / 1000;
      last = now;
      const { moving: run, hover, highlight: lit } = state.current;
      const ease = still ? 1 : 1 - Math.pow(0.008, dt);
      g.clearRect(0, 0, width, height);
      for (const t of tiles.current) {
        t.x += (t.tx - t.x) * ease;
        t.y += (t.ty - t.y) * ease;
        t.s += (t.ts - t.s) * ease;
        t.o += (t.to - t.o) * ease;
        if (run && !hover) t.angle += t.speed * dt;
        const cos = Math.cos(t.angle);
        const sin = Math.sin(t.angle);
        const dx = t.x - width / 2;
        const dy = t.y - height / 2;
        t.px = width / 2 + dx * cos - dy * sin;
        t.py = height / 2 + dx * sin + dy * cos + (run ? Math.sin(now / 900 + t.seed) * 1.4 : 0);
        const { naturalWidth: iw, naturalHeight: ih } = t.img;
        if (!iw) continue;
        const ratio = RATIOS[t.seed % RATIOS.length]!;
        const big = t === hover || entryKey(t.entry) === lit;
        const side = t.s * (0.84 + (t.seed % 9) * 0.04) * (big ? 1.7 : 1);
        const w = ratio < 1 ? side * ratio : side;
        const h = ratio < 1 ? side : side / ratio;
        // Seeded crop, so pages that share a photo still look different.
        const crop = Math.min(iw / ratio, ih) / (1 + (t.seed % 5) * 0.1);
        const sx = (iw - crop * ratio) * (((t.seed >>> 8) % 11) / 10);
        const sy = (ih - crop) * (((t.seed >>> 16) % 11) / 10);
        g.globalAlpha = t.o;
        g.drawImage(t.img, sx, sy, crop * ratio, crop, t.px - w / 2, t.py - h / 2, w, h);
      }
      g.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };

    const resize = new ResizeObserver(() => {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = box.width;
      height = box.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      layout();
    });
    resize.observe(canvas);
    // No drawing while the map is scrolled out of view.
    const visible = new IntersectionObserver(([item]) => {
      cancelAnimationFrame(frame);
      last = performance.now();
      if (item?.isIntersecting) frame = requestAnimationFrame(draw);
    });
    visible.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visible.disconnect();
    };
  }, []);

  const find = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    return tiles.current.find((t) => t.o > 0.5 && Math.abs(t.px - x) < t.s / 2 + 3 && Math.abs(t.py - y) < t.s / 2 + 3) ?? null;
  };

  return (
    <div className="relative h-full w-full">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`block h-full w-full ${tip ? 'cursor-pointer' : ''}`}
        onMouseMove={(e) => {
          const t = find(e);
          state.current.hover = t;
          setTip(t && { title: t.entry.title, src: t.img.src, x: Math.min(t.px + 24, e.currentTarget.clientWidth - 230), y: Math.max(0, Math.min(t.py + 24, e.currentTarget.clientHeight - 230)) });
        }}
        onMouseLeave={() => {
          state.current.hover = null;
          setTip(null);
        }}
        onClick={(e) => {
          const t = find(e);
          if (t) onPick(t.entry);
        }}
      />
      {tip && (
        <div className="pointer-events-none absolute w-[230px] rounded-lg bg-text-primary p-2 text-sm text-bg-primary" style={{ left: Math.max(0, tip.x), top: tip.y }}>
          <img alt="" src={tip.src} className="mb-2 h-36 w-full rounded object-cover" />
          {tip.title}
        </div>
      )}
      <button type="button" onClick={() => setMoving((m) => !m)} className="focus-ring absolute bottom-0 start-0 rounded-md bg-bg-tertiary px-3 py-1.5 text-sm text-text-secondary">
        {moving ? 'Pause motion' : 'Play motion'}
      </button>
    </div>
  );
}
