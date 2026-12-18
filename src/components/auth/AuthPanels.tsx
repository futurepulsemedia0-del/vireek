import { useEffect, useRef, useState, type RefObject } from 'react';
import { VireekMark } from '@/components/brand/VireekMark';
import { AuthIcon } from './AuthIcon';

/* ------------------------------------------------------------------ */
/*  Reduced motion: OS setting OR the Accessibility Center class       */
/* ------------------------------------------------------------------ */

export function useAuthReducedMotion(): boolean {
  const read = () =>
    typeof window !== 'undefined' &&
    ((typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
      document.documentElement.classList.contains('a11y-reduce-motion'));
  const [rm, setRm] = useState(read);
  useEffect(() => {
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const update = () => setRm(read());
    mq?.addEventListener('change', update);
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    update();
    return () => {
      mq?.removeEventListener('change', update);
      mo.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return rm;
}

/** Shared pause/play state for ambient canvases (WCAG 2.2.2: the moving background can always be paused). */
function usePlayState(reduced: boolean) {
  const [playing, setPlaying] = useState(!reduced);
  const playRef = useRef(playing);
  const wakeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    setPlaying(!reduced);
  }, [reduced]);
  useEffect(() => {
    playRef.current = playing;
    wakeRef.current();
  }, [playing]);
  return { playing, setPlaying, playRef, wakeRef };
}

function PlayButton({ playing, onToggle }: { playing: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="vk-play vk-amb-pp" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={!playing}>
      <AuthIcon name={playing ? 'pause' : 'play'} />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Sky — volumetric cumulus (WebGL). Login / SSO panel.               */
/* ------------------------------------------------------------------ */

const SKY_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R;uniform float T;uniform sampler2D tx;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float nz(vec3 x){vec3 p=floor(x),f=fract(x);f=f*f*(3.-2.*f);vec2 uv=(p.xy+vec2(37.,17.)*p.z+f.xy+.5)/256.;vec2 rg=texture2D(tx,uv).yx;return mix(rg.x,rg.y,f.z);}
const float Y0=1.6,Y1=3.4;
float dens(vec3 p){float hh=clamp((p.y-Y0)/(Y1-Y0),0.,1.);
 float shape=smoothstep(0.,.1,hh)*(1.-smoothstep(.45,1.,hh));
 vec3 q=(p+vec3(T*.55,0.,T*.22))*.32;
 float f=.5*nz(q)+.25*nz(q*2.03+1.7)+.125*nz(q*4.01+3.1)+.0625*nz(q*8.03+5.3)+.03125*nz(q*16.1+7.9);
 return clamp((f-.535-(1.-shape)*.45)*4.4,0.,1.);}
void main(){vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;
 vec3 rd=normalize(vec3(uv.x*1.05,uv.y*1.05+.4,1.));vec3 sun=normalize(vec3(-.52,.5,.7));
 float sd=max(dot(rd,sun),0.);
 vec3 hor=vec3(.74,.86,.97),zen=vec3(.10,.32,.74);
 float k=clamp(rd.y,0.,1.);vec3 sky=mix(hor,zen,pow(k,.55));
 sky+=vec3(1.,.93,.80)*(pow(sd,8.)*.22+pow(sd,90.)*.5+smoothstep(.9995,.9999,sd)*1.2);
 vec3 col=sky;float Tr=1.;vec3 acc=vec3(0.);
 if(rd.y>.015){
  float t0=Y0/rd.y,t1=min(Y1/rd.y,t0+45.);float dt=(t1-t0)/48.;float t=t0+dt*h(gl_FragCoord.xy);
  vec3 sunC=vec3(1.,.96,.88)*1.5,amb=vec3(.52,.62,.80);
  for(int i=0;i<48;i++){
   vec3 p=rd*t;float d=dens(p);
   if(d>.004){
    float dl=dens(p+sun*.55),dl2=dens(p+sun*1.4);
    float dif=clamp(1.-(dl*.7+dl2*.45),0.,1.);dif=dif*dif*(.35+.65*clamp((d-dl)*2.2+.5,0.,1.));
    float hh=clamp((p.y-Y0)/(Y1-Y0),0.,1.);
    vec3 lc=sunC*dif*1.1+amb*(.35+.55*hh);
    float a=1.-exp(-d*dt*.75);
    acc+=Tr*a*lc;Tr*=1.-a;
    if(Tr<.03)break;}
   t+=dt;}
  float fog=exp(-t0*.008);acc=mix(hor*1.02*(1.-Tr),acc,fog);
  col=sky*Tr+acc;}
 col=mix(col,hor,exp(-max(rd.y,0.)*14.)*.55);
 col=col/(1.+.08*col);col=pow(col,vec3(.97));col+=(h(gl_FragCoord.xy)-.5)*.012;
 gl_FragColor=vec4(col,1.);}`;

export function SkyPanel() {
  const hostRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const reduced = useAuthReducedMotion();
  const { playing, setPlaying, playRef, wakeRef } = usePlayState(reduced);

  useEffect(() => {
    const host = hostRef.current;
    const cv = cvRef.current;
    if (!host || !cv) return undefined;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = cv.getContext('webgl', { antialias: false, powerPreference: 'low-power' }) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    let ok = !!gl;
    let T = 20;
    let vis = true;
    let raf = 0;
    let last = 0;
    let dead = false;
    let U: { R: WebGLUniformLocation | null; T: WebGLUniformLocation | null; tx: WebGLUniformLocation | null } = { R: null, T: null, tx: null };
    let tex: WebGLTexture | null = null;
    let prog: WebGLProgram | null = null;

    if (gl) {
      try {
        const g = gl;
        const mk = (ty: number, src: string) => {
          const o = g.createShader(ty)!;
          g.shaderSource(o, src);
          g.compileShader(o);
          if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o) ?? 'shader');
          return o;
        };
        prog = g.createProgram()!;
        g.attachShader(prog, mk(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
        g.attachShader(prog, mk(g.FRAGMENT_SHADER, SKY_FS));
        g.linkProgram(prog);
        const buf = g.createBuffer();
        g.bindBuffer(g.ARRAY_BUFFER, buf);
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
        const N = 256;
        const r = new Uint8Array(N * N);
        const d = new Uint8Array(N * N * 4);
        let q = 1234567;
        for (let i = 0; i < N * N; i++) {
          q = (Math.imul(q, 1103515245) + 12345) >>> 0;
          r[i] = (q >>> 16) & 255;
        }
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            const i = y * N + x;
            const j = ((y + 17) % N) * N + ((x + 37) % N);
            d[i * 4] = r[i];
            d[i * 4 + 1] = r[j];
            d[i * 4 + 2] = 0;
            d[i * 4 + 3] = 255;
          }
        }
        tex = g.createTexture();
        g.bindTexture(g.TEXTURE_2D, tex);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, N, N, 0, g.RGBA, g.UNSIGNED_BYTE, d);
        (
          [
            [g.TEXTURE_MIN_FILTER, g.LINEAR],
            [g.TEXTURE_MAG_FILTER, g.LINEAR],
            [g.TEXTURE_WRAP_S, g.REPEAT],
            [g.TEXTURE_WRAP_T, g.REPEAT],
          ] as const
        ).forEach(([k, v]) => g.texParameteri(g.TEXTURE_2D, k, v));
        g.useProgram(prog);
        const a = g.getAttribLocation(prog, 'a');
        g.enableVertexAttribArray(a);
        g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
        U = { R: g.getUniformLocation(prog, 'R'), T: g.getUniformLocation(prog, 'T'), tx: g.getUniformLocation(prog, 'tx') };
      } catch {
        ok = false;
      }
    }

    const draw = () => {
      if (!ok || !gl || !prog) return;
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform2f(U.R, cv.width, cv.height);
      gl.uniform1f(U.T, T);
      gl.uniform1i(U.tx, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const size = () => {
      if (!ok || !gl) return;
      const r = host.getBoundingClientRect();
      if (!r.width) return;
      const d = Math.min(window.devicePixelRatio || 1, 1.25) * (window.innerWidth < 900 ? 0.7 : 0.6);
      cv.width = Math.max(2, (r.width * d) | 0);
      cv.height = Math.max(2, (r.height * d) | 0);
      gl.viewport(0, 0, cv.width, cv.height);
      draw();
    };
    const tick = (now: number) => {
      raf = 0;
      if (dead || !playRef.current || !vis || document.hidden) return;
      T += Math.min((now - last) / 1000, 0.05);
      last = now;
      draw();
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && !dead && ok && playRef.current && vis && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    wakeRef.current = wake;
    const io = new IntersectionObserver(([e]) => {
      vis = e.isIntersecting;
      wake();
    });
    io.observe(host);
    const ro = new ResizeObserver(size);
    ro.observe(host);
    document.addEventListener('visibilitychange', wake);
    size();
    wake();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', wake);
      wakeRef.current = () => undefined;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={hostRef} className="vk-filmhost" data-testid="auth-sky">
      <canvas
        ref={cvRef}
        aria-hidden="true"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', background: 'linear-gradient(#1a52bd,#bcdcf7)' }}
      />
      <PlayButton playing={playing} onToggle={() => setPlaying((p) => !p)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Tide — ambient canvas scene + the big animated mark. Sign-up panel. */
/* ------------------------------------------------------------------ */

const TOK = ['bg-page', 'bg-card', 'bg-well', 'border', 'border-strong', 'clay-graphic', 'clay-tint', 'clay-tint-border', 'text-muted'] as const;
type TideTokens = Record<string, string>;
const ssm = (a: number, b: number, x: number) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const calmAt = (x: number, y: number, w: number, h: number) => ssm(0.55, 1.15, Math.hypot((x - w / 2) / (w * 0.36), (y - h * 0.5) / (h * 0.27)));

function drawTide(ctx: CanvasRenderingContext2D, tk: TideTokens, w: number, h: number, t: number) {
  const TC = (n: string, a = 1) => `rgba(${tk[n]},${a})`;
  ctx.fillStyle = TC('bg-page');
  ctx.fillRect(0, 0, w, h);
  const hz = h * 0.6;
  const K = 26;
  const sx = w * 0.5;
  const sy = h * 0.17 + 3 * Math.sin(t * 0.2);
  const sr = Math.min(w, h) * 0.045;
  /* soft sun: wide glow, slowly turning rays, breathing rings, lit core */
  const glow = ctx.createRadialGradient(sx, sy, sr * 0.4, sx, sy, sr * 6);
  glow.addColorStop(0, TC('clay-tint-border', 0.85));
  glow.addColorStop(0.35, TC('clay-tint', 0.55));
  glow.addColorStop(1, TC('clay-tint', 0));
  ctx.fillStyle = glow;
  ctx.fillRect(sx - sr * 6, sy - sr * 6, sr * 12, sr * 12);
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.5;
  for (let r = 0; r < 16; r++) {
    const a = (r * Math.PI) / 8 + t * 0.06;
    const long = r % 2 === 0;
    const r0 = sr * 1.55;
    const r1 = sr * (long ? 2.35 : 1.95);
    ctx.strokeStyle = TC('clay-graphic', long ? 0.55 : 0.3);
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
    ctx.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1);
    ctx.stroke();
  }
  [3.1, 4.2].forEach((k, i) => {
    ctx.strokeStyle = TC('clay-tint-border', i ? 0.35 : 0.6);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * (k + 0.08 * Math.sin(t * 0.6 + i * 1.7)), 0, 7);
    ctx.stroke();
  });
  const core = ctx.createRadialGradient(sx - sr * 0.3, sy - sr * 0.3, sr * 0.1, sx, sy, sr);
  core.addColorStop(0, TC('clay-tint', 1));
  core.addColorStop(0.35, TC('clay-graphic', 0.9));
  core.addColorStop(1, TC('clay-graphic', 1));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, 7);
  ctx.fill();
  /* quiet pad behind the mark so its line reads cleanly against the water */
  const mw = Math.max(240, Math.min(window.innerWidth * 0.32, w * 0.92, h * 0.62, 440));
  const pad = ctx.createRadialGradient(w / 2, h / 2, mw * 0.2, w / 2, h / 2, mw * 0.62);
  pad.addColorStop(0, TC('bg-page', 0.88));
  pad.addColorStop(0.7, TC('bg-page', 0.55));
  pad.addColorStop(1, TC('bg-page', 0));
  ctx.fillStyle = pad;
  ctx.fillRect(w / 2 - mw, h / 2 - mw, mw * 2, mw * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = TC('border-strong', 0.8);
  ctx.beginPath();
  ctx.moveTo(0, hz);
  ctx.lineTo(w, hz);
  ctx.stroke();
  for (let k = 1; k <= K; k++) {
    const f = Math.pow(k / K, 1.7);
    const y0 = hz + (h - hz) * f;
    const amp = 1.5 + 12 * f;
    const wl = 0.02 - 0.013 * f;
    ctx.lineWidth = 1 + f * 1.2;
    let prev: [number, number] | null = null;
    for (let x = 0; x <= w + 10; x += 10) {
      const y = y0 + amp * Math.sin(x * wl + t * (0.5 + f * 0.4) + k * 1.7) + amp * 0.5 * Math.sin(x * wl * 2.3 - t * 0.4 + k);
      if (prev) {
        ctx.strokeStyle = TC('border-strong', calmAt(x, y, w, h) * (0.25 + 0.55 * f));
        ctx.beginPath();
        ctx.moveTo(prev[0], prev[1]);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      prev = [x, y];
    }
    const wd = sr * (1.7 - f) * (0.7 + 0.5 * Math.sin(t * 1.1 + k * 2));
    ctx.strokeStyle = TC('clay-graphic', 0.75 * (1 - f * 0.6));
    ctx.lineWidth = 2 + f * 1.5;
    ctx.beginPath();
    ctx.moveTo(sx - wd, y0 + 2);
    ctx.lineTo(sx + wd, y0 + 2);
    ctx.stroke();
  }
}

function readTideTokens(host: HTMLElement): TideTokens {
  const app = (host.closest('.vk-app') as HTMLElement | null) ?? document.documentElement;
  const cs = getComputedStyle(app);
  const out: TideTokens = {};
  TOK.forEach((n) => {
    out[n] = cs.getPropertyValue(`--${n}`).trim().split(/\s+/).join(',');
  });
  return out;
}

export function TidePanel() {
  const hostRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const reduced = useAuthReducedMotion();
  const { playing, setPlaying, playRef, wakeRef } = usePlayState(reduced);

  useEffect(() => {
    const host = hostRef.current;
    const cv = cvRef.current;
    const ctx = cv?.getContext('2d');
    if (!host || !cv || !ctx) return undefined;
    let tk = readTideTokens(host);
    let T = 18;
    let vis = true;
    let raf = 0;
    let last = 0;
    let W = 0;
    let H = 0;
    let dead = false;
    const draw = () => drawTide(ctx, tk, W, H, T);
    const size = () => {
      const r = host.getBoundingClientRect();
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width;
      H = r.height;
      if (!W) return;
      cv.width = W * d;
      cv.height = H * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      draw();
    };
    const tick = (now: number) => {
      raf = 0;
      if (dead || !playRef.current || !vis || document.hidden) return;
      T += Math.min((now - last) / 1000, 0.05);
      last = now;
      draw();
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && !dead && playRef.current && vis && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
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
      tk = readTideTokens(host);
      draw();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    document.addEventListener('visibilitychange', wake);
    size();
    wake();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', wake);
      wakeRef.current = () => undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animated = playing && !reduced;
  return (
    <div ref={hostRef} className="vk-filmhost" data-testid="auth-tide">
      <canvas ref={cvRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
      <div className="vk-amb-mark">
        <VireekMark key={animated ? 'a' : 's'} size={440} className="" animated={animated} intro="once" interactive={animated} loop decorative />
      </div>
      <PlayButton playing={playing} onToggle={() => setPlaying((p) => !p)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Story — invite panels                                              */
/* ------------------------------------------------------------------ */

export function StartList({ labels }: { labels?: readonly string[] }) {
  const items = labels ?? ['Create your account', 'Connect your phone number', 'Take your first call'];
  return (
    <div className="vk-start">
      <h3>Getting started</h3>
      <ol>
        {items.map((x, i) => (
          <li key={x}>
            <i>{i + 1}</i>
            <span>{x}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function StoryPanelMark({ markRef }: { markRef?: RefObject<HTMLDivElement> }) {
  const reduced = useAuthReducedMotion();
  return (
    <div className="vk-panelmark" ref={markRef}>
      <VireekMark size={340} animated={!reduced} intro="once" interactive={!reduced} loop={false} decorative />
    </div>
  );
}
