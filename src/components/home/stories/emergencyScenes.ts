import type { CanvasFrame } from '@/hooks/useCanvasLoop';
import { clamp, rgba, type Palette, type Pointer } from '@/lib/storyCanvas';

/**
 * Canvas scenes for EmergencyPanels. Every colour comes from the Palette (design tokens read at runtime).
 * Each scene keeps its own state in a closure, so replacing the scene resets it.
 */
export type SceneKind = 'water' | 'spark' | 'frost' | 'rain' | 'lock' | 'smoke' | 'door';

export interface Scene {
  draw: (frame: CanvasFrame, pointer: Pointer, palette: Palette) => void;
}

type Ctx = CanvasRenderingContext2D;

function wash(ctx: Ctx, w: number, h: number, pal: Palette, tint: string, strength: number): void {
  ctx.fillStyle = rgba(pal.bg, 1);
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgba(tint, 0));
  g.addColorStop(1, rgba(tint, strength));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/* ---------------- plumbing: ripples + rising water ---------------- */
function waterScene(): Scene {
  interface Ripple { x: number; y: number; r: number; a: number }
  let ripples: Ripple[] = [];
  let sinceDrop = 0;
  let lastX = -999;
  let lastY = -999;
  return {
    draw({ ctx, width: w, height: h, time, delta }, ptr, pal) {
      wash(ctx, w, h, pal, pal.cta, 0.3);
      sinceDrop += delta;
      if (ptr.pressed) {
        ripples.push({ x: ptr.x, y: ptr.y, r: 2, a: 1 });
        ptr.pressed = false;
      } else if (ptr.inside && Math.hypot(ptr.x - lastX, ptr.y - lastY) > 36) {
        lastX = ptr.x;
        lastY = ptr.y;
        ripples.push({ x: ptr.x, y: ptr.y, r: 2, a: 0.8 });
      } else if (sinceDrop > 700) {
        sinceDrop = 0;
        ripples.push({ x: w * (0.15 + Math.random() * 0.7), y: h * (0.3 + Math.random() * 0.5), r: 2, a: 0.9 });
      }
      ripples = ripples.filter((o) => o.a > 0.02).slice(-60);
      ctx.lineWidth = 2;
      for (const o of ripples) {
        o.r += delta * 0.1;
        o.a -= delta * 0.00045;
        for (let k = 0; k < 3; k++) {
          const rr = o.r - k * 12;
          if (rr <= 0) continue;
          ctx.beginPath();
          ctx.ellipse(o.x, o.y, rr, rr * 0.42, 0, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(pal.info, Math.max(0, o.a - k * 0.2));
          ctx.stroke();
        }
      }
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h * (0.86 - k * 0.03) + Math.sin(x * 0.012 + time * 0.0018 * (k + 1) + k) * 9);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = rgba(pal.cta, 0.2 + k * 0.08);
        ctx.fill();
      }
    },
  };
}

/* ---------------- electrical: lightning that lands on the cursor ---------------- */
type Segment = readonly [number, number, number, number];
function bolt(x1: number, y1: number, x2: number, y2: number, offset: number, out: Segment[]): void {
  if (offset < 4) {
    out.push([x1, y1, x2, y2]);
    return;
  }
  const mx = (x1 + x2) / 2 + (Math.random() - 0.5) * offset;
  const my = (y1 + y2) / 2 + (Math.random() - 0.5) * offset;
  bolt(x1, y1, mx, my, offset / 2, out);
  bolt(mx, my, x2, y2, offset / 2, out);
}

function sparkScene(): Scene {
  interface Bolt { seg: Segment[]; a: number; flash: number }
  let bolts: Bolt[] = [];
  let since = 0;
  return {
    draw({ ctx, width: w, height: h, delta }, ptr, pal) {
      wash(ctx, w, h, pal, pal.cta, 0.18);
      since += delta;
      if (ptr.pressed || since > 900) {
        since = 0;
        ptr.pressed = false;
        const toX = ptr.inside ? ptr.x : w * (0.2 + Math.random() * 0.6);
        const toY = ptr.inside ? ptr.y : h * (0.5 + Math.random() * 0.4);
        const seg: Segment[] = [];
        bolt(w * (0.15 + Math.random() * 0.7), -10, toX, toY, Math.min(w, h) * 0.5, seg);
        bolts.push({ seg, a: 1, flash: 1 });
      }
      bolts = bolts.filter((b) => b.a > 0.02);
      for (const b of bolts) {
        b.a -= delta * 0.0021;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.shadowColor = rgba(pal.cta, 1);
        ctx.shadowBlur = 24;
        ctx.strokeStyle = rgba(pal.ink, Math.max(0, b.a));
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (const s of b.seg) {
          ctx.moveTo(s[0], s[1]);
          ctx.lineTo(s[2], s[3]);
        }
        ctx.stroke();
        ctx.restore();
        if (b.flash > 0.05) {
          ctx.fillStyle = rgba(pal.cta, b.flash * 0.12);
          ctx.fillRect(0, 0, w, h);
          b.flash *= 0.8;
        }
      }
      // a row of outlets along the floor
      for (let i = 0; i < 9; i++) {
        const x = w * (0.08 + i * 0.105);
        const y = h * 0.9;
        ctx.fillStyle = rgba(pal.ink, 0.18);
        ctx.fillRect(x, y, 26, 18);
        ctx.fillStyle = rgba(pal.bg, 0.8);
        ctx.fillRect(x + 6, y + 5, 3, 8);
        ctx.fillRect(x + 17, y + 5, 3, 8);
      }
    },
  };
}

/* ---------------- HVAC: frost that melts around the cursor ---------------- */
function frostScene(): Scene {
  interface Flake { x: number; y: number; r: number; v: number; d: number }
  let flakes: Flake[] | null = null;
  return {
    draw({ ctx, width: w, height: h, time, delta }, ptr, pal) {
      if (flakes === null) {
        flakes = Array.from({ length: 170 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.6, v: 0.4 + Math.random() * 1.1, d: Math.random() * 6 }));
      }
      wash(ctx, w, h, pal, pal.info, 0.22);
      if (ptr.inside) {
        const g = ctx.createRadialGradient(ptr.x, ptr.y, 0, ptr.x, ptr.y, 230);
        g.addColorStop(0, rgba(pal.accent, 0.45));
        g.addColorStop(1, rgba(pal.accent, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      const dt = delta / 16;
      for (const p of flakes) {
        const heat = ptr.inside ? clamp(1 - Math.hypot(p.x - ptr.x, p.y - ptr.y) / 190) : 0;
        p.y += (heat > 0 ? -p.v * heat * 2.4 + p.v * 0.2 : p.v) * dt;
        p.x += Math.sin(time * 0.001 + p.d) * 0.4 * dt;
        if (p.y > h + 5 || p.y < -5) {
          p.y = heat > 0 ? h + 2 : -3;
          p.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + heat * 0.6), 0, Math.PI * 2);
        ctx.fillStyle = heat > 0.08 ? rgba(pal.accent, 0.55 + heat * 0.4) : rgba(pal.ink, 0.8);
        ctx.fill();
      }
    },
  };
}

/* ---------------- roofing: wind-bent rain on a roof with one leak ---------------- */
function rainScene(): Scene {
  interface Drop { x: number; y: number; l: number; v: number }
  interface Splash { x: number; y: number; a: number }
  let drops: Drop[] | null = null;
  let splashes: Splash[] = [];
  let drip = 0;
  return {
    draw({ ctx, width: w, height: h, delta }, ptr, pal) {
      if (drops === null) {
        drops = Array.from({ length: 200 }, () => ({ x: Math.random() * w, y: Math.random() * h, l: 10 + Math.random() * 16, v: 11 + Math.random() * 9 }));
      }
      wash(ctx, w, h, pal, pal.info, 0.14);
      const dt = delta / 16;
      const wind = ptr.inside ? (ptr.x / w - 0.5) * 14 : 2.5;
      const peakX = w * 0.5;
      const peakY = h * 0.5;
      const left = { x: w * 0.06, y: h * 0.88 };
      const right = { x: w * 0.94, y: h * 0.88 };
      const roofY = (x: number): number => {
        if (x < left.x || x > right.x) return h + 9;
        return x < peakX
          ? left.y + (peakY - left.y) * ((x - left.x) / (peakX - left.x))
          : peakY + (right.y - peakY) * ((x - peakX) / (right.x - peakX));
      };
      ctx.strokeStyle = rgba(pal.info, 0.6);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const p of drops) {
        p.y += p.v * dt;
        p.x += wind * 0.6 * dt;
        if (p.x > w + 20) p.x = -20;
        if (p.x < -20) p.x = w + 20;
        const ry = roofY(p.x);
        if (p.y > ry) {
          if (Math.random() < 0.35) splashes.push({ x: p.x, y: ry, a: 1 });
          p.y = -20;
          p.x = Math.random() * w;
        }
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - wind * 1.2, p.y - p.l);
      }
      ctx.stroke();
      ctx.fillStyle = rgba(pal.panel, 1);
      ctx.strokeStyle = rgba(pal.ink, 0.25);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(peakX, peakY);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(right.x, h + 5);
      ctx.lineTo(left.x, h + 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      splashes = splashes.filter((s) => s.a > 0.05).slice(-80);
      for (const s of splashes) {
        s.a -= 0.08 * dt;
        ctx.beginPath();
        ctx.arc(s.x, s.y, (1 - s.a) * 10 + 2, Math.PI, 0);
        ctx.strokeStyle = rgba(pal.info, Math.max(0, s.a));
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      // the leak: one copper drip under the roof line ("live / urgent")
      const lx = w * 0.6;
      const ly = roofY(lx) + 16;
      drip = (drip + 3.2 * dt) % (h * 0.45);
      ctx.fillStyle = rgba(pal.accent, 1);
      ctx.beginPath();
      ctx.arc(lx, ly + drip, 4.5, 0, Math.PI * 2);
      ctx.fill();
    },
  };
}

/* ---------------- locksmith: pin tumblers that lift under the cursor ---------------- */
function lockScene(): Scene {
  const PINS = 7;
  let lift: number[] | null = null;
  return {
    draw({ ctx, width: w, height: h, time, delta }, ptr, pal) {
      if (lift === null) lift = Array.from({ length: PINS }, () => 0);
      wash(ctx, w, h, pal, pal.cta, 0.16);
      const dt = Math.min(delta, 50) / 16;
      const left = w * 0.1;
      const span = w * 0.8;
      const step = span / (PINS - 1);
      const shear = h * 0.42;
      const pinW = Math.max(18, Math.min(34, w * 0.035));
      // the cylinder body and the shear line
      ctx.fillStyle = rgba(pal.panel, 1);
      ctx.fillRect(left - step * 0.5, shear - 8, span + step, h * 0.18);
      ctx.strokeStyle = rgba(pal.ink, 0.22);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left - step * 0.5, shear - 8, span + step, h * 0.18);
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(left - step * 0.5, shear + 6);
      ctx.lineTo(left + span + step * 0.5, shear + 6);
      ctx.strokeStyle = rgba(pal.info, 0.7);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < PINS; i++) {
        const x = left + i * step;
        const near = ptr.inside ? clamp(1 - Math.abs(ptr.x - x) / (step * 1.6)) : 0;
        // With no pointer the pins "pick" themselves in a slow wave.
        const idle = (Math.sin(time * 0.0016 + i * 0.9) + 1) * 0.5 * 0.55;
        const target = ptr.inside ? near * (0.35 + clamp(1 - ptr.y / h) * 0.65) : idle;
        const cur = lift[i] ?? 0;
        const next = cur + (target - cur) * Math.min(1, 0.14 * dt);
        lift[i] = next;
        const travel = h * 0.2 * next;
        const set = next > 0.5;
        ctx.fillStyle = rgba(set ? pal.info : pal.ink, set ? 0.9 : 0.5);
        ctx.fillRect(x - pinW / 2, shear - 8 - h * 0.18 - travel, pinW, h * 0.18);
        ctx.fillStyle = rgba(pal.ink, 0.28);
        ctx.fillRect(x - pinW / 2, shear + 6 + h * 0.02 - travel * 0.4, pinW, h * 0.1);
        // spring above each pin
        ctx.strokeStyle = rgba(pal.muted, 0.7);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const top = shear - 8 - h * 0.18 - travel;
        for (let k = 0; k <= 6; k++) ctx.lineTo(x + (k % 2 === 0 ? -pinW * 0.3 : pinW * 0.3), top - (k * (h * 0.11 - travel * 0.4)) / 6);
        ctx.stroke();
      }
      ctx.fillStyle = rgba(pal.ink, 0.12);
      ctx.fillRect(0, h * 0.9, w, h * 0.1);
    },
  };
}

/* ---------------- restoration: smoke that drifts away from the cursor ---------------- */
function smokeScene(): Scene {
  interface Puff { x: number; y: number; r: number; v: number; a: number; d: number }
  interface Ember { x: number; y: number; a: number }
  let puffs: Puff[] | null = null;
  let embers: Ember[] = [];
  const seed = (w: number, h: number, fresh: boolean): Puff => ({
    x: w * (0.1 + Math.random() * 0.8),
    y: fresh ? h + 40 : Math.random() * h,
    r: 40 + Math.random() * 70,
    v: 0.35 + Math.random() * 0.7,
    a: 0.08 + Math.random() * 0.1,
    d: Math.random() * 6,
  });
  return {
    draw({ ctx, width: w, height: h, time, delta }, ptr, pal) {
      if (puffs === null) puffs = Array.from({ length: 46 }, () => seed(w, h, false));
      wash(ctx, w, h, pal, pal.muted, 0.22);
      const dt = Math.min(delta, 50) / 16;
      for (const p of puffs) {
        p.y -= p.v * dt;
        p.x += Math.sin(time * 0.0007 + p.d) * 0.35 * dt;
        if (ptr.inside) {
          const dx = p.x - ptr.x;
          const dy = p.y - ptr.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 220) {
            const push = (1 - dist / 220) * 3.2 * dt;
            p.x += (dx / (dist || 1)) * push;
            p.y += (dy / (dist || 1)) * push * 0.6;
          }
        }
        if (p.y < -p.r) Object.assign(p, seed(w, h, true));
        p.r += 0.05 * dt;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, rgba(pal.ink, p.a));
        g.addColorStop(1, rgba(pal.ink, 0));
        ctx.fillStyle = g;
        ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
      // a few embers near the floor ("live / urgent")
      if (Math.random() < 0.12 * dt) embers.push({ x: w * (0.1 + Math.random() * 0.8), y: h * 0.92, a: 1 });
      embers = embers.filter((e) => e.a > 0.03).slice(-40);
      for (const e of embers) {
        e.y -= 1.1 * dt;
        e.x += Math.sin(time * 0.004 + e.y * 0.05) * 0.5 * dt;
        e.a -= 0.012 * dt;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = rgba(pal.accent, Math.max(0, e.a));
        ctx.fill();
      }
    },
  };
}

/* ---------------- garage door: panels that roll up and down with the cursor ---------------- */
function doorScene(): Scene {
  let open = 0.5;
  return {
    draw({ ctx, width: w, height: h, time, delta }, ptr, pal) {
      wash(ctx, w, h, pal, pal.info, 0.14);
      const dt = Math.min(delta, 50) / 16;
      // Pointer height sets how far the door is open; with no pointer it slowly cycles and stalls halfway ("stuck").
      const target = ptr.inside ? 1 - clamp(ptr.y / h) : 0.3 + 0.25 * Math.sin(time * 0.0011);
      open += (target - open) * Math.min(1, 0.08 * dt);
      const left = w * 0.14;
      const right = w * 0.86;
      const top = h * 0.12;
      const floor = h * 0.9;
      const frameH = floor - top;
      const panels = 6;
      const panelH = frameH / panels;
      // Closed: the panels fill the whole frame. Open: they roll up and stack tightly at the top.
      const spread = 1 - open * 0.86;
      // the opening: light spilling out of the garage as the door lifts
      const lit = ctx.createLinearGradient(0, top, 0, floor);
      lit.addColorStop(0, rgba(pal.ink, 0));
      lit.addColorStop(1, rgba(pal.ink, 0.14 * open));
      ctx.fillStyle = lit;
      ctx.fillRect(left, top, right - left, frameH);
      for (let i = panels - 1; i >= 0; i--) {
        const y = top + i * panelH * spread;
        ctx.fillStyle = rgba(pal.panel, 1);
        ctx.fillRect(left, y, right - left, panelH - 3);
        ctx.strokeStyle = rgba(pal.ink, 0.22);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(left, y, right - left, panelH - 3);
        ctx.fillStyle = rgba(pal.ink, 0.1);
        for (let k = 0; k < 4; k++) ctx.fillRect(left + (right - left) * (0.08 + k * 0.24), y + panelH * 0.22, (right - left) * 0.16, panelH * 0.4);
      }
      // side tracks and the door frame
      ctx.strokeStyle = rgba(pal.muted, 0.8);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(left - 6, top);
      ctx.lineTo(left - 6, floor);
      ctx.moveTo(right + 6, top);
      ctx.lineTo(right + 6, floor);
      ctx.stroke();
      // the floor line, and one copper warning lamp ("urgent")
      ctx.fillStyle = rgba(pal.ink, 0.16);
      ctx.fillRect(0, floor, w, h - floor);
      const blink = Math.sin(time * 0.006) > 0 ? 1 : 0.25;
      ctx.beginPath();
      ctx.arc(right + 28, top + 14, 6, 0, Math.PI * 2);
      ctx.fillStyle = rgba(pal.accent, blink);
      ctx.fill();
    },
  };
}

export function createScene(kind: SceneKind): Scene {
  switch (kind) {
    case 'water':
      return waterScene();
    case 'spark':
      return sparkScene();
    case 'frost':
      return frostScene();
    case 'rain':
      return rainScene();
    case 'lock':
      return lockScene();
    case 'smoke':
      return smokeScene();
    case 'door':
      return doorScene();
  }
}
