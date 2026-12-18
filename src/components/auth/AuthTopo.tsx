import { useEffect, useRef, useState } from 'react';
import { PlayButton, useAuthReducedMotion, usePlayState } from './AuthPanels';

/* ------------------------------------------------------------------ */
/*  Topo — live contour map (WebGL). Login / SSO panel.                */
/*                                                                     */
/*  One fragment shader draws everything: a slowly evolving height     */
/*  field is turned into anti-aliased iso-lines (thin minor + stronger */
/*  major every 5th), warmed by a soft glow. A "probe" (dot + ring)    */
/*  follows the pointer with a spring and lifts the terrain under it.  */
/*  Colours come ONLY from the app tokens (re-read on theme change).   */
/* ------------------------------------------------------------------ */

/** Evolution speed of the terrain (1 = the reference recording; higher = faster morphing). */
export const TOPO_SPEED = 1.6;
/** World units across the panel's height (shared by the shader and the pointer mapping). */
const WORLD = 2.4;

const TOPO_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R;uniform float T;uniform vec2 M;uniform vec2 G;uniform float MI;uniform float PX;uniform float AMP;uniform float DOT;
uniform vec3 cBg;uniform vec3 cTint;uniform vec3 cTintB;uniform vec3 cLine;uniform vec3 cInk;
const float LV=18.;
float hs(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(mix(hs(i),hs(i+vec3(1.,0.,0.)),f.x),mix(hs(i+vec3(0.,1.,0.)),hs(i+vec3(1.,1.,0.)),f.x),f.y),
            mix(mix(hs(i+vec3(0.,0.,1.)),hs(i+vec3(1.,0.,1.)),f.x),mix(hs(i+vec3(0.,1.,1.)),hs(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
float fbm(vec3 q){float a=.5,s=0.;mat2 m=mat2(.8,-.6,.6,.8);
 for(int i=0;i<4;i++){s+=a*vn(q);q.xy=m*q.xy*2.03+1.7;q.z=q.z*1.55+.3;a*=.5;}
 return s/.9375;}
float F(vec2 p){
 vec3 q=vec3(p*.85+vec2(T*.012,-T*.008),T*.11);
 float f=(fbm(q)-.5)*1.5+.5;
 vec2 d=p-M;
 f+=MI*(.34+.04*sin(T*1.7))*exp(-dot(d,d)*7.);
 return f;}
float iso(float v,float gw,float wpx){
 float d=abs(fract(v+.5)-.5)/max(gw,1e-4);
 return (1.-smoothstep(wpx*.5-.5,wpx*.5+.5,d))*smoothstep(.002,.012,gw);}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;vec2 p=uv*${WORLD.toFixed(1)};
 float f=F(p);float v=f*LV;
#ifdef DERIV
 float gw=fwidth(v);
#else
 float e=${WORLD.toFixed(1)}/R.y;float gw=abs(F(p+vec2(e,0.))*LV-v)+abs(F(p+vec2(0.,e))*LV-v);
#endif
 float near=exp(-dot(p-M,p-M)*.9);
 float glow=clamp(exp(-length(p-G)*1.25),0.,1.);
 vec3 col=mix(cBg,cTint,glow);
 float mn=iso(v,gw,PX*1.05);
 float mj=iso(v*.2,gw*.2,PX*1.7);
 col=mix(col,mix(cLine,cTintB,.35+.65*near),mn*(.3+.5*near)*AMP);
 col=mix(col,mix(cTintB,cInk,.55+.45*near),mj*(.55+.4*near)*AMP);
 vec2 mp=.5*R+M/${WORLD.toFixed(1)}*R.y;
 float dp=length(gl_FragCoord.xy-mp)/PX;
 float rr=13.+3.*sin(T*2.2);
 col=mix(col,cInk,(1.-smoothstep(.5,1.5,abs(dp-rr)))*.5*DOT);
 col=mix(col,cInk,(1.-smoothstep(2.3,3.7,dp))*DOT);
 col=mix(col,cBg,(1.-smoothstep(1.1,1.9,dp))*.85*DOT);
 col+=(hs(vec3(gl_FragCoord.xy,1.))-.5)/255.;
 gl_FragColor=vec4(col,1.);}`;

type RGB = [number, number, number];
const TOPO_TOKENS = ['bg-page', 'clay-tint', 'clay-tint-border', 'border-strong', 'clay-graphic'] as const;
type TopoColors = Record<(typeof TOPO_TOKENS)[number], RGB>;

function parseRgb(raw: string): RGB | null {
  const n = raw.match(/-?\d*\.?\d+/g)?.slice(0, 3).map(Number);
  if (!n || n.length < 3 || n.some((x) => !Number.isFinite(x))) return null;
  const k = n.some((x) => x > 1) ? 255 : 1;
  return [n[0] / k, n[1] / k, n[2] / k];
}

function readTopoColors(host: HTMLElement): TopoColors | null {
  const app = (host.closest('.vk-app') as HTMLElement | null) ?? document.documentElement;
  const cs = getComputedStyle(app);
  const out: Partial<TopoColors> = {};
  for (const t of TOPO_TOKENS) {
    const c = parseRgb(cs.getPropertyValue(`--${t}`));
    if (!c) return null;
    out[t] = c;
  }
  return out as TopoColors;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;
const UNIFORM_NAMES = ['R', 'T', 'M', 'G', 'MI', 'PX', 'AMP', 'DOT', 'cBg', 'cTint', 'cTintB', 'cLine', 'cInk'] as const;

/**
 * `ambient` = the faint version that sits behind the form on phones / tablets (no probe dot,
 * lower line contrast, lower resolution). The default is the full panel inside the desktop arch.
 */
export function TopoPanel({ ambient = false }: { ambient?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const reduced = useAuthReducedMotion();
  const { playing, setPlaying, playRef, wakeRef } = usePlayState(reduced);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const cv = cvRef.current;
    if (!host || !cv) return undefined;

    let gl: WebGLRenderingContext | null = null;
    let prog: WebGLProgram | null = null;
    let U: Uniforms = {};
    let ok = false;
    let dead = false;
    let vis = true;
    let raf = 0;
    let last = 0;
    let T = 40 + Math.random() * 200;
    let scale = 1;
    let frames = 0;
    let ema = 0.0167;
    let colors = readTopoColors(host);
    /* probe: smoothed position + influence, and where it wants to be */
    let mx = 0;
    let my = 0;
    let mi = 0.6;
    let tx = 0;
    let ty = 0;
    let tmi = 0.6;

    const build = (): boolean => {
      try {
        gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' }) as WebGLRenderingContext | null;
      } catch {
        gl = null;
      }
      if (!gl || !colors) return false;
      try {
        const g = gl;
        const deriv = !!g.getExtension('OES_standard_derivatives');
        const mk = (ty: number, src: string) => {
          const o = g.createShader(ty);
          if (!o) throw new Error('shader');
          g.shaderSource(o, src);
          g.compileShader(o);
          if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o) ?? 'shader');
          return o;
        };
        const head = deriv ? '#extension GL_OES_standard_derivatives : enable\n#define DERIV 1\n' : '';
        prog = g.createProgram();
        if (!prog) throw new Error('program');
        g.attachShader(prog, mk(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
        g.attachShader(prog, mk(g.FRAGMENT_SHADER, head + TOPO_FS));
        g.linkProgram(prog);
        if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error('link');
        const buf = g.createBuffer();
        g.bindBuffer(g.ARRAY_BUFFER, buf);
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
        g.useProgram(prog);
        const a = g.getAttribLocation(prog, 'a');
        g.enableVertexAttribArray(a);
        g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
        U = {};
        UNIFORM_NAMES.forEach((n) => {
          U[n] = g.getUniformLocation(prog as WebGLProgram, n);
        });
        return true;
      } catch {
        return false;
      }
    };

    const pushColors = () => {
      if (!ok || !gl || !colors) return;
      gl.uniform3fv(U.cBg, colors['bg-page']);
      gl.uniform3fv(U.cTint, colors['clay-tint']);
      gl.uniform3fv(U.cTintB, colors['clay-tint-border']);
      gl.uniform3fv(U.cLine, colors['border-strong']);
      gl.uniform3fv(U.cInk, colors['clay-graphic']);
    };

    const draw = () => {
      if (!ok || !gl) return;
      gl.uniform2f(U.R, cv.width, cv.height);
      gl.uniform1f(U.T, T);
      gl.uniform2f(U.M, mx, my);
      gl.uniform2f(U.G, mx * 0.5, my * 0.5);
      gl.uniform1f(U.MI, mi);
      gl.uniform1f(U.PX, cv.width / Math.max(1, host.clientWidth));
      gl.uniform1f(U.AMP, ambient ? 0.55 : 1);
      gl.uniform1f(U.DOT, ambient ? 0 : 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const size = () => {
      if (!ok || !gl) return;
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let k = dpr * (ambient ? 0.6 : 0.85) * scale;
      const cap = ambient ? 450000 : 900000;
      const px = r.width * r.height * k * k;
      if (px > cap) k *= Math.sqrt(cap / px);
      cv.width = Math.max(2, Math.round(r.width * k));
      cv.height = Math.max(2, Math.round(r.height * k));
      gl.viewport(0, 0, cv.width, cv.height);
      draw();
    };

    const rest = () => {
      tx = Math.sin(T * 0.35) * 0.1;
      ty = Math.cos(T * 0.27) * 0.07;
      tmi = 0.6;
    };

    const onMove = (e: PointerEvent) => {
      if (ambient || !playRef.current) return;
      const r = host.getBoundingClientRect();
      const inside = e.clientX >= r.left - 40 && e.clientX <= r.right + 40 && e.clientY >= r.top - 40 && e.clientY <= r.bottom + 40;
      if (!inside || !r.height) {
        rest();
        return;
      }
      const hx = (r.width / r.height) * (WORLD / 2) - 0.06;
      const hy = WORLD / 2 - 0.06;
      tx = Math.max(-hx, Math.min(hx, ((e.clientX - r.left - r.width / 2) / r.height) * WORLD));
      ty = Math.max(-hy, Math.min(hy, -((e.clientY - r.top - r.height / 2) / r.height) * WORLD));
      tmi = 1;
    };
    const onLeave = (e: MouseEvent) => {
      if (!e.relatedTarget) rest();
    };

    const tick = (now: number) => {
      raf = 0;
      if (dead || !ok || !playRef.current || !vis || document.hidden) return;
      const raw = (now - last) / 1000;
      const dt = Math.min(raw, 0.05);
      last = now;
      T += dt * TOPO_SPEED;
      if (tmi < 1) rest();
      mx += (tx - mx) * (1 - Math.exp(-dt * 7));
      my += (ty - my) * (1 - Math.exp(-dt * 7));
      mi += (tmi - mi) * (1 - Math.exp(-dt * 4));
      /* adaptive quality: if the device cannot hold ~40fps, shrink the render buffer (never grow) */
      ema = ema * 0.92 + Math.min(raw, 0.2) * 0.08;
      frames += 1;
      if (frames > 45 && ema > 0.026 && scale > 0.5) {
        scale *= 0.82;
        ema = 0.0167;
        frames = 0;
        size();
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && !dead && ok && playRef.current && vis && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    ok = build();
    setFallback(!ok);
    pushColors();
    wakeRef.current = wake;

    const io = new IntersectionObserver(([e]) => {
      vis = e.isIntersecting;
      wake();
    });
    io.observe(host);
    const ro = new ResizeObserver(size);
    ro.observe(host);
    /* light ⇄ dark (or high-contrast): re-read the tokens and repaint */
    const mo = new MutationObserver(() => {
      colors = readTopoColors(host) ?? colors;
      pushColors();
      draw();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('mouseout', onLeave);
    const onLost = (e: Event) => {
      e.preventDefault();
      ok = false;
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onRestored = () => {
      ok = build();
      setFallback(!ok);
      pushColors();
      size();
      wake();
    };
    cv.addEventListener('webglcontextlost', onLost);
    cv.addEventListener('webglcontextrestored', onRestored);
    size();
    wake();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('mouseout', onLeave);
      cv.removeEventListener('webglcontextlost', onLost);
      cv.removeEventListener('webglcontextrestored', onRestored);
      wakeRef.current = () => undefined;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ambient]);

  const canvas = <canvas ref={cvRef} aria-hidden="true" />;

  if (ambient) {
    return (
      <>
        <div ref={hostRef} className="vk-topo vk-topo-ambient" data-testid="auth-topo-ambient" data-fallback={fallback ? '' : undefined} aria-hidden="true">
          {canvas}
        </div>
        {!fallback && <PlayButton playing={playing} onToggle={() => setPlaying((p) => !p)} className="vk-topo-pp" />}
      </>
    );
  }
  return (
    <div ref={hostRef} className="vk-filmhost vk-topo" data-testid="auth-topo" data-fallback={fallback ? '' : undefined}>
      {canvas}
      {!fallback && <PlayButton playing={playing} onToggle={() => setPlaying((p) => !p)} />}
    </div>
  );
}
