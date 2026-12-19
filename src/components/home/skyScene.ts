// Imperative engine for <SkyHero />. It runs outside React on purpose: it updates every frame.
//
// Why scrolling stays light (every rule matters):
//  1. The section is NOT pinned. It is ordinary page flow, so the browser scrolls it natively; the frame simply
//     "opens" over the first half-screen of scroll. Nothing ever holds the page back.
//  2. Zero layout work per frame. Only `clip-path` / `transform` are written (and only when the value changed);
//     the only thing read is `scrollY`. Geometry is cached in fit() and refreshed by ResizeObserver.
//  3. Two-pass WebGL. The expensive part (the cloud noise) is rendered into a small texture (~0.5 texel per CSS px);
//     the full-resolution pass only samples it and adds grain + the grid. That is ~8x fewer noise evaluations than
//     one full-resolution shader, so a scroll frame no longer competes with the GPU work.
//  4. A resolution governor lowers the pixel ratio by itself if frames take too long.
//  5. The loop only runs while the section is on screen, idles when paused and goes fully idle under reduced motion.

// ───────────────────────────── tuning ─────────────────────────────
const SKY_SPEED = 6; //             cloud drift at rest (the previous release used 2.4)
const SCROLL_BOOST = 0.0022; //     extra drift per px/s of scroll velocity: clouds "rush" when you scroll
const MAX_BOOST = 3.5; //           cap for that boost (x multiplier on top of SKY_SPEED)
const PARALLAX = 0.6; //            clouds move this fraction of the scrolled distance (depth)
const MAX_DPR = 1.25; //               start resolution cap (the cloud pass is resolution independent, so this is cheap)
const MIN_DPR = 0.75; //            the governor never goes below this
const CLOUD_TEXELS = 0.5; //       cloud texture resolution, texels per CSS px
const GROW_DIST = 0.5; //           the frame is fully open after scrolling this fraction of its own height
// Entrance, in seconds: flat grid, then it sinks into a tunnel, then the card rises out of it.
const DRAW_FOR = 0.9; //            the grid lines draw themselves in
const SINK_AT = 1.1;
const SINK_FOR = 1.3;
const RISE_AT = 2.65;
const RISE_FOR = 1.1;
const TUNNEL_SCALE = 0.2; //        size of the tunnel's back wall relative to its mouth

// ───────────────────────────── shaders ─────────────────────────────
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
`;

/** Pass 1 (small texture): cloud coverage c (R), deep-blue weight (G), slow paper tint (B). */
const FS_CLOUD = `${HEAD}
uniform vec2 R,S;uniform float D,T,Z,Y;
float fbm3(vec2 p){float v=0.,a=.5;for(int i=0;i<3;i++){v+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v*1.107;}
float fbm5(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
void main(){
 vec2 P=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/D;
 vec2 u=(P-S*.5+vec2(0.,Y))/640.*Z;u.y*=1.35;
 vec2 w=vec2(fbm3(u*1.3+vec2(T*.05,0.)),fbm3(u*1.3+vec2(5.2,T*.04)));
 float f=fbm5(u*1.7+w*1.7+vec2(T*.055,-T*.008));
 float top=1.-P.y/S.y;
 float c=smoothstep(.32,.7,f+(top-.5)*.34);
 float dp=0.;
 if(c>.5){dp=smoothstep(.55,.95,fbm3(u*3.1-w+T*.02))*c;}
 gl_FragColor=vec4(c,dp,n(P/70.),1.);
}`;

/**
 * Pass 2 (full resolution): grain, colour, and the grid.
 * The grid is regular outside the "well". Around the card (rect C) it sinks into a one-cell frustum: the outer
 * rectangle B sits on grid lines, the grid lines run straight from B to the card edge and converge, exactly like a
 * recessed window. For a point inside the ring, t (0 at B, 1 at the card) is the smallest of the four normalised
 * edge depths, which also yields the four corner diagonals for free (they are where two depths are equal).
 */
const FS_COMPOSE = `${HEAD}
uniform sampler2D U;uniform vec2 R,O;uniform vec4 C,B;uniform float D,G,RG,A;
float line(float d){return 1.-smoothstep(.4,1.2,d);}
void main(){
 vec2 P=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/D;
 vec2 ctr=C.xy+C.zw*.5;
 /* booking ripple nudges the grid, never the clouds */
 float rr=length((P-ctr)*vec2(1.,1.15))-RG*620.;
 float rg=exp(-rr*rr/1800.)*step(0.,RG)*max(0.,1.-RG*.6);
 vec2 Q=P+normalize(P-ctr+.001)*rg*8.;
 /* clouds as grain */
 vec4 tx=texture2D(U,gl_FragCoord.xy/R);
 float cs=max(1.,floor(D+.25));
 vec2 cell=floor(gl_FragCoord.xy/cs);
 float g1=h(cell),g2=n(P/4.5)*.6+n(P/13.)*.4;
 float ink=clamp(tx.r+(g1-.5)*.4+(g2-.5)*.18,0.,1.);
 ink=smoothstep(.22,.78,ink);
 vec3 paper=vec3(.902,.875,.820)+(tx.b-.5)*.035;
 vec3 pale=vec3(.624,.773,.839),sky=vec3(.345,.600,.741),deep=vec3(.235,.494,.667);
 vec3 blue=mix(pale,sky,smoothstep(.25,.75,tx.r+(g2-.5)*.5));
 blue=mix(blue,deep,tx.g);
 vec3 col=mix(paper,blue,ink);
 col=mix(col,paper,step(.965,h(cell+17.))*.35*tx.r);
 col+=(h(cell+3.)-.5)*.024;
 /* grid */
 vec2 I0=C.xy,I1=C.xy+C.zw;
 float dL=I0.x-B.x,dR=B.z-I1.x,dT=I0.y-B.y,dB=B.w-I1.y;
 float tl=(Q.x-B.x)/dL,tr=(B.z-Q.x)/dR,tt=(Q.y-B.y)/dT,tb=(B.w-Q.y)/dB;
 float t=min(min(tl,tr),min(tt,tb));
 float ln=0.;
 if(t<0.||dL<.6||dT<.6){
  vec2 l=abs(fract((Q-O)/G+.5)-.5)*G;
  vec2 id=floor((Q-O)/G+.5),size=R/D;
  float v=line(l.x)*step(P.y,A*size.y*(1.+1.6*h(vec2(id.x,3.))));
  float hz=line(l.y)*step(P.x,A*size.x*(1.+1.6*h(vec2(7.,id.y))));
  ln=max(v,hz);
 }else if(t<=1.){
  float sx=C.z/(B.z-B.x),sy=C.w/(B.w-B.y);
  if(t==tt||t==tb){
   float f=1.-t+t*sx;
   float k=I0.x-B.x*sx;
   float xo=(Q.x-t*k)/f;
   float dx=abs(fract((xo-O.x)/G+.5)-.5)*G;
   float dd=t==tt?dT:dB;
   float tn=(xo*(sx-1.)+k)/dd;
   ln=max(line(dx*f/sqrt(1.+tn*tn)),line(t*dd));
  }else{
   float f=1.-t+t*sy;
   float k=I0.y-B.y*sy;
   float yo=(Q.y-t*k)/f;
   float dy=abs(fract((yo-O.y)/G+.5)-.5)*G;
   float dd=t==tl?dL:dR;
   float tn=(yo*(sy-1.)+k)/dd;
   ln=max(line(dy*f/sqrt(1.+tn*tn)),line(t*dd));
  }
  /* cross lines on the walls, spaced evenly in depth; they fade out before they could merge */
  float s=t==tt||t==tb?sx:sy,dd=t==tl?dL:t==tr?dR:t==tt?dT:dB;
  float f=1.-t+t*s,z=(1./f-1.)/.16;
  float px=dd*f*f*.16/max(1.-s,.001);
  ln=max(ln,line(abs(fract(z+.5)-.5)*px)*smoothstep(2.5,6.,px)*step(.5,z)*smoothstep(.22,.38,1.-s));
  ln=max(ln,line((1.-t)*dd));
 }else{
  /* back wall of the tunnel: the same grid, seen from far away */
  vec2 s=C.zw/(B.zw-B.xy);
  vec2 q=(Q-ctr)/s+ctr;
  vec2 l=abs(fract((q-O)/G+.5)-.5)*G*s;
  ln=line(min(l.x,l.y))*smoothstep(3.,8.,G*min(s.x,s.y));
 }
 col=mix(col,vec3(.078,.106,.129),ln*.9);
 gl_FragColor=vec4(col,1.);
}`;

/** Exposed for tests and tooling only. */
export const SKY_SHADERS = { VS, FS_CLOUD, FS_COMPOSE } as const;

// ───────────────────────────── story ─────────────────────────────
const CALLS = [
  { ask: 'My AC just stopped and it’s 96° in here.', reply: 'I can have someone out today at 2:30.', job: 'AC repair', when: 'Today 2:30', urgent: true },
  { ask: 'There’s water coming through the kitchen ceiling.', reply: 'A plumber can be there by 4:00.', job: 'Leak repair', when: 'Today 4:00', urgent: true },
  { ask: 'Can someone quote a panel upgrade?', reply: 'Thursday at 10 is open. I’ll book it.', job: 'Panel quote', when: 'Thu 10:00', urgent: false },
  { ask: 'A few shingles blew off last night.', reply: 'We can inspect it tomorrow at 9.', job: 'Roof check', when: 'Fri 9:00', urgent: false },
];
type Call = (typeof CALLS)[number];
const CALL_SECONDS = 7.2;
/** The longest line the card can ever show: the card is measured with it so its height never changes mid-story. */
const LONGEST = CALLS.flatMap((c) => [c.ask, c.reply]).map((t) => `“${t}”`).reduce((a, b) => (b.length > a.length ? b : a));

// ───────────────────────────── layout (pure, unit-tested) ─────────────────────────────
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (v: number) => v * v * (3 - 2 * v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (v: number, m: number) => ((v % m) + m) % m;

export type SkyGrid = { G: number; gap: number; nx: number; cw: number };
export type SkyCardLayout = {
  ny: number; ch: number; left: number; top: number; OX: number; OY: number;
  /** The well's outer rectangle [x0, y0, x1, y1]; every edge lies on a grid line. */
  ring: [number, number, number, number];
};

/** Cell size, ring thickness and card width: the card plus its ring always spans a whole number of cells. */
export function planGrid(W: number): SkyGrid {
  const narrow = W < 700;
  const G = narrow ? Math.max(34, Math.round(W / 10)) : Math.round(clamp(W / 30, 42, 52));
  const gap = Math.round(G * (narrow ? 0.6 : 0.8));
  const room = Math.max(4, 2 * Math.floor((narrow ? W - 8 : W - 2 * G) / G / 2)); // most even cell count that fits
  const nx = narrow ? room : Math.min(room, 2 * Math.ceil(440 / G / 2)); // phones: as wide as fits; else about 440px
  return { G, gap, nx, cw: nx * G - 2 * gap };
}

/** Completes the plan once the card's natural height is known. The ring stays centred on whole grid cells. */
export function planCard(W: number, H: number, g: SkyGrid, naturalH: number): SkyCardLayout {
  const { G, gap, nx, cw } = g;
  const ny = Math.max(2, Math.ceil((naturalH + 2 * G * 0.45) / G));
  const ch = Math.max(naturalH, ny * G - 2 * gap);
  // Edges at W/2 ± nx·G/2 must land on grid lines: an even cell count has a line at the centre, an odd one a half-cell off.
  const OX = mod(W / 2 + (nx % 2 ? G / 2 : 0), G);
  const OY = mod(H / 2 + (ny % 2 ? G / 2 : 0), G);
  return {
    ny, ch, OX, OY,
    left: Math.round(W / 2 - cw / 2),
    top: Math.round(H / 2 - ch / 2),
    ring: [W / 2 - (nx * G) / 2, H / 2 - (ny * G) / 2, W / 2 + (nx * G) / 2, H / 2 + (ny * G) / 2],
  };
}

// ───────────────────────────── WebGL plumbing ─────────────────────────────
type Locs<K extends string> = Record<K, WebGLUniformLocation | null>;
type Scene = {
  pa: WebGLProgram; pb: WebGLProgram; buffer: WebGLBuffer; tex: WebGLTexture; fbo: WebGLFramebuffer;
  ua: Locs<'R' | 'S' | 'D' | 'T' | 'Z' | 'Y'>;
  ub: Locs<'U' | 'R' | 'O' | 'C' | 'B' | 'D' | 'G' | 'RG' | 'A'>;
  tw: number; th: number;
};
type Placed = { el: HTMLElement; l: number; t: number; out: boolean };

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[SkyHero] shader compile failed', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function link(gl: WebGLRenderingContext, fragment: string) {
  const program = gl.createProgram();
  const vs = compile(gl, gl.VERTEX_SHADER, VS);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  if (!program || !vs || !fs) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.deleteShader(vs); // freed together with the program
  gl.deleteShader(fs);
  gl.bindAttribLocation(program, 0, 'p');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[SkyHero] shader link failed', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function locations<K extends string>(gl: WebGLRenderingContext, program: WebGLProgram, names: readonly K[]) {
  return Object.fromEntries(names.map((k) => [k, gl.getUniformLocation(program, k)])) as Locs<K>;
}

function createScene(gl: WebGLRenderingContext): Scene | null {
  const pa = link(gl, FS_CLOUD);
  const pb = link(gl, FS_COMPOSE);
  const buffer = gl.createBuffer();
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  if (!pa || !pb || !buffer || !tex || !fbo) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return {
    pa, pb, buffer, tex, fbo, tw: 0, th: 0,
    ua: locations(gl, pa, ['R', 'S', 'D', 'T', 'Z', 'Y']),
    ub: locations(gl, pb, ['U', 'R', 'O', 'C', 'B', 'D', 'G', 'RG', 'A']),
  };
}

/** (Re)allocates the cloud texture. Returns false when the framebuffer is not usable (the CSS fallback takes over). */
function sizeTexture(gl: WebGLRenderingContext, s: Scene, tw: number, th: number) {
  if (s.tw === tw && s.th === th) return true;
  gl.bindTexture(gl.TEXTURE_2D, s.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  s.tw = tw;
  s.th = th;
  return ok;
}

function destroyScene(gl: WebGLRenderingContext, s: Scene) {
  gl.deleteProgram(s.pa);
  gl.deleteProgram(s.pb);
  gl.deleteBuffer(s.buffer);
  gl.deleteTexture(s.tex);
  gl.deleteFramebuffer(s.fbo);
}

/** Starts the scene inside `root` and returns a cleanup function. `isPaused` is read on every frame. */
export function mountSkyScene(root: HTMLElement, isPaused: () => boolean): () => void {
  const $ = <T extends Element = HTMLElement>(name: string) => root.querySelector(`[data-sky="${name}"]`) as T;
  const stage = $('stage'), pin = $('pin'), frame = $('frame'), card = $('card'), jobs = $('jobs');
  const quote = $('quote'), kind = $('kind'), who = $('who'), bar = $('bar'), button = $<HTMLButtonElement>('pause');
  const canvas = $<HTMLCanvasElement>('canvas');
  const steps = Array.from(root.querySelectorAll<HTMLLIElement>('.sky-steps li'));

  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const isStill = () => Boolean(media?.matches) || /^(reduce|stop)$/.test(document.documentElement.dataset.motion ?? '');

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'default'' });
  let scene = gl ? createScene(gl) : null;
  if (!scene) root.classList.add('sky-static'); // CSS fallback: flat paper + grid, the card still works

  // layout cache (refreshed in fit(), never in the frame loop)
  let W = 0, H = 0, D = 0, G = 64, OX = 0, OY = 0;
  let cardBox: [number, number, number, number] = [0, 0, 0, 0];
  let ring: [number, number, number, number] = [0, 0, 0, 0];
  let skyTop = 68, stageTop = 0;
  // animation state
  let intro = 0, lastRise = -1, time = 0, flow = 0, clock = 0, callIndex = 0, step = -1, ringAt = -9, k = 0;
  let lastY = window.scrollY, scrollSpeed = 0, drawnY = NaN, drawnK = NaN;
  let raf = 0, last = 0, visible = false, sizeDirty = true, dirty = true, wasStill = false;
  let ema = 16.7, slowFrames = 0;
  let halfRate = false;
  let lastClip = '', lastBtn = '', lastBar = -1, lastWho = '';
  const placed: Placed[] = [];
  const timers = new Set<number>();

  function resizeCanvas() {
    canvas.width = Math.max(1, Math.round(W * D));
    canvas.height = Math.max(1, Math.round(H * D));
    if (gl && scene) {
      const texel = Math.min(D, 1) * CLOUD_TEXELS;
      if (!sizeTexture(gl, scene, Math.max(2, Math.ceil(W * texel)), Math.max(2, Math.ceil(H * texel)))) {
        destroyScene(gl, scene);
        scene = null;
        root.classList.add('sky-static');
      }
    }
    dirty = true;
  }

  function fit() {
    const header = document.querySelector('header');
    skyTop = header ? header.offsetHeight : 68;
    root.style.setProperty('--sky-top', `${skyTop}px`);
    W = pin.clientWidth;
    H = pin.clientHeight;
    const maxD = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (!D || D > maxD) D = maxD; // keeps any reduction the governor already made
    resizeCanvas();

    // Measure the tallest state of the card once, so the story never changes its height (and the ring always fits it).
    const grid = planGrid(W);
    const shown = quote.textContent ?? '';
    card.style.width = `${grid.cw}px`;
    card.style.minHeight = '0px';
    quote.style.minHeight = '0px';
    quote.textContent = LONGEST;
    quote.style.minHeight = `${quote.offsetHeight}px`;
    quote.textContent = shown;
    const plan = planCard(W, H, grid, card.offsetHeight);
    card.style.minHeight = `${plan.ch}px`;
    card.style.transform = 'none';
    card.style.left = `${plan.left}px`;
    card.style.top = `${plan.top}px`;

    G = grid.G;
    OX = plan.OX;
    OY = plan.OY;
    ring = plan.ring;
    cardBox = [plan.left, plan.top, card.offsetWidth, card.offsetHeight];
    stageTop = stage.getBoundingClientRect().top + window.scrollY;
    jobs.textContent = '';
    placed.length = 0;
    lastClip = lastBtn = '';
    lastRise = -1;
    sizeDirty = false;
  }

  /** Drops the booked job into a free calendar cell (two cells wide) that touches neither the ring nor another job. */
  function book(call: Call) {
    const narrow = W < 700, side = W * (narrow ? 0.06 : 0.08), m = G * 0.5, w = G * (narrow ? 3 : 2);
    const free: { l: number; t: number }[] = [];
    for (let l = OX - G * Math.ceil(OX / G); l < W; l += G) {
      for (let t = OY - G * Math.ceil(OY / G); t < H; t += G) {
        if (l < side || l + w > W - side || t < H * 0.06 || t + G > H * 0.9) continue;
        if (l < ring[2] + m && l + w > ring[0] - m && t < ring[3] + m && t + G > ring[1] - m) continue;
        if (placed.some((p) => Math.abs(p.l - l) < w + G * 0.9 && Math.abs(p.t - t) < G * 1.9)) continue;
        free.push({ l, t });
      }
    }
    const slot = free[Math.floor(Math.random() * free.length)];
    if (!slot) return;
    const el = document.createElement('div');
    el.className = 'sky-job';
    const when = document.createElement('b');
    const what = document.createElement('span');
    when.textContent = call.when;
    what.textContent = call.job;
    el.append(when, what);
    Object.assign(el.style, { left: `${slot.l + 1}px`, top: `${slot.t + 1}px`, width: `${w - 2}px`, height: `${G - 2}px` });
    jobs.append(el);
    placed.push({ el, l: slot.l, t: slot.t, out: false });
    const live = placed.filter((p) => !p.out);
    const oldest = live[0];
    if (oldest && live.length > (narrow ? 3 : 6)) {
      oldest.out = true;
      oldest.el.classList.add('out');
      const id = window.setTimeout(() => {
        timers.delete(id);
        oldest.el.remove();
        const i = placed.indexOf(oldest);
        if (i >= 0) placed.splice(i, 1);
      }, 700);
      timers.add(id);
    }
  }

  function speaker(name: 'caller' | 'sarah') {
    if (lastWho === name) return;
    lastWho = name;
    who.dataset.speaker = name;
    who.textContent = name === 'sarah' ? 'Sarah' : 'Caller';
  }

  function say(text: string, from: number, name: 'caller' | 'sarah') {
    const full = `“${text}”`;
    const shown = full.slice(0, Math.max(0, Math.floor((clock - from) * 38)));
    speaker(name);
    if (quote.textContent !== shown) quote.textContent = shown;
    card.classList.toggle('talk', shown.length < full.length);
  }

  function setBar(v: number) {
    const q = Math.round(clamp(v) * 100);
    if (q === lastBar) return;
    lastBar = q;
    bar.style.transform = `scaleX(${q / 100})`;
  }

  function advanceCall(dt: number) {
    clock += dt;
    const call = CALLS[callIndex % CALLS.length]!;
    if (step < 0) {
      step = 0;
      ringAt = time;
      steps.forEach((li) => { li.className = ''; });
      kind.textContent = call.urgent ? 'Emergency flagged' : 'Details captured';
    }
    if (clock > 0.3 && step < 1) { step = 1; steps[0]!.className = 'on'; }
    if (step < 2 && clock > 0.3) say(call.ask, 0.3, 'caller');
    if (clock > 2.6 && step < 2) { step = 2; steps[1]!.className = call.urgent ? 'on hot' : 'on'; }
    if (step >= 2) say(call.reply, 2.6, 'sarah');
    if (clock > 4.6 && step < 3) { step = 3; steps[2]!.className = 'on'; book(call); ringAt = time; }
    setBar(clock / CALL_SECONDS);
    if (clock > CALL_SECONDS) { clock = 0; step = -1; callIndex++; }
  }

  const introProgress = (still: boolean, at: number, length: number) => (still ? 1 : ease(clamp((intro - at) / length)));

  /** The far end of the well: the mouth (flat), then a small back wall (deep), then exactly the card. */
  function innerRect(still: boolean): [number, number, number, number] {
    const sink = introProgress(still, SINK_AT, SINK_FOR);
    const rise = introProgress(still, RISE_AT, RISE_FOR);
    const [x0, y0, x1, y1] = ring;
    const mouth = [x0, y0, x1 - x0, y1 - y0] as const;
    const deep = [(x0 + x1 - mouth[2] * TUNNEL_SCALE) / 2, (y0 + y1 - mouth[3] * TUNNEL_SCALE) / 2, mouth[2] * TUNNEL_SCALE, mouth[3] * TUNNEL_SCALE] as const;
    const at = (i: 0 | 1 | 2 | 3) => mix(mix(mouth[i], deep[i], sink), cardBox[i], rise);
    return [at(0), at(1), at(2), at(3)];
  }

  /** Slides the card up from the bottom edge of its own box; transform and clip-path only. */
  function placeCard(rise: number) {
    const q = Math.round(rise * 1000) / 1000;
    if (q === lastRise) return;
    lastRise = q;
    const hidden = (1 - q) * cardBox[3];
    card.style.transform = q === 1 ? 'none' : `translate3d(0,${hidden.toFixed(1)}px,0)`;
    card.style.clipPath = q === 1 ? '' : `inset(0 0 ${hidden.toFixed(1)}px 0)`;
    card.style.visibility = q === 0 ? 'hidden' : '';
  }

  function render(still: boolean, scrolled: number) {
    if (!gl || !scene) return;
    const { ua, ub } = scene;
    const age = time - ringAt;
    // pass 1: clouds into the small texture
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
    gl.viewport(0, 0, scene.tw, scene.th);
    gl.useProgram(scene.pa);
    gl.uniform2f(ua.R, scene.tw, scene.th);
    gl.uniform2f(ua.S, W, H);
    gl.uniform1f(ua.D, scene.tw / W);
    gl.uniform1f(ua.T, still ? 8 : flow + 8);
    gl.uniform1f(ua.Z, mix(1.22, 0.94, k));
    gl.uniform1f(ua.Y, still ? 0 : scrolled * PARALLAX);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // pass 2: grain + grid at full resolution
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(scene.pb);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.uniform1i(ub.U, 0);
    gl.uniform2f(ub.R, canvas.width, canvas.height);
    gl.uniform2f(ub.O, OX, OY);
    const [ix, iy, iw, ih] = innerRect(still);
    gl.uniform4f(ub.C, ix, iy, iw, ih);
    gl.uniform4f(ub.B, ring[0], ring[1], ring[2], ring[3]);
    gl.uniform1f(ub.D, D);
    gl.uniform1f(ub.G, G);
    gl.uniform1f(ub.A, still ? 1 : ease(clamp(intro / DRAW_FOR)));
    gl.uniform1f(ub.RG, still || age > 1.6 ? -1 : age);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function draw(now: number) {
    raf = requestAnimationFrame(draw);
    const rawDt = now - last;
    last = now;
    const dt = clamp(rawDt / 1000, 0.001, 0.05);
    if (sizeDirty) fit();
    const still = isStill(), paused = isPaused();

    // ── scroll → how far the frame has opened (only scrollY is read; no layout)
    const sy = window.scrollY;
    const scrolled = sy + skyTop - stageTop;
    const p = clamp(scrolled / Math.max(1, H * GROW_DIST));
    const target = still ? 0 : ease(p);
    k += (target - k) * (1 - Math.exp(-dt * 10));
    if (Math.abs(target - k) < 0.0005) k = target;
    scrollSpeed += (Math.abs(sy - lastY) / dt - scrollSpeed) * (1 - Math.exp(-dt * 5));
    lastY = sy;

    // ── frame + button: clip-path / transform only, written only when the value changed
    const wide = W >= 700;
    const clip = `inset(${mix(2, 0, k).toFixed(3)}% ${mix(wide ? 4.5 : 3, 0, k).toFixed(3)}% round ${mix(wide ? 20 : 16, 0, k).toFixed(2)}px)`;
    if (clip !== lastClip) { frame.style.clipPath = clip; lastClip = clip; }
    const btnTf = `translate3d(${(-mix(W * (wide ? 0.045 : 0.03), 0, k)).toFixed(1)}px,${(-mix(H * 0.02, 0, k)).toFixed(1)}px,0)`;
    if (btnTf !== lastBtn) { button.style.transform = btnTf; lastBtn = btnTf; }

    // ── story + clock
    if (still) {
      if (step !== 3) {
        step = 3;
        speaker('sarah');
        quote.textContent = `“${CALLS[0]!.reply}”`;
        kind.textContent = 'Emergency flagged';
        steps.forEach((li) => { li.className = 'on'; });
        card.classList.remove('talk');
        setBar(1);
      }
    } else if (paused) {
      card.classList.remove('talk');
    } else {
      time += dt;
      flow += dt * SKY_SPEED * (1 + Math.min(MAX_BOOST, scrollSpeed * SCROLL_BOOST)); // scrolling makes the sky rush
      intro += dt;
      if (!scene || intro >= RISE_AT + RISE_FOR) advanceCall(dt);
    }
    placeCard(scene ? introProgress(still, RISE_AT, RISE_FOR) : 1);

    // Under reduced motion nothing changes between frames: draw once, then stay idle. Paused: redraw only on scroll.
    const moved = sy !== drawnY || Math.abs(k - drawnK) > 1e-4;
    const needsDraw = still ? dirty || !wasStill : !paused || dirty || moved;
    wasStill = still;
    if (!needsDraw) return;
    // وقتی اسکرول نمی‌شود، آسمان با ۳۰fps کافی است (نصف بار GPU)
    if (!still && !dirty && !moved && intro > RISE_AT + RISE_FOR) {
      halfRate = !halfRate;
      if (halfRate) return;
    }
    dirty = false;
    drawnY = sy;
    drawnK = k;
    if (!gl || !scene) return;

    // ── resolution governor: if frames are consistently slow, render fewer pixels (never visible as a jump)
    if (!still && !paused && rawDt < 120) {
      ema += (rawDt - ema) * 0.1;
      slowFrames = ema > 19 ? slowFrames + 1 : 0;
      if (slowFrames > 20 && D > MIN_DPR + 0.01) {
        D = Math.max(MIN_DPR, D - 0.2);
        resizeCanvas();
        slowFrames = 0;
        ema = 16.7;
      }
    }
    render(still, scrolled);
  }

  // The loop only runs while the section is on screen (background tabs are already throttled by rAF).
  function setVisible(next: boolean) {
    if (next === visible) return;
    visible = next;
    if (next) {
      last = performance.now();
      lastY = window.scrollY;
      raf = requestAnimationFrame(draw);
    } else cancelAnimationFrame(raf);
  }

  const onResize = () => { if (pin.clientWidth !== W || pin.clientHeight !== H) sizeDirty = true; };
  const onLoad = () => { sizeDirty = true; }; // fonts / images may have moved the stage
  const onMotion = () => { dirty = true; };
  const onVisibility = () => { if (!document.hidden) { last = performance.now(); lastY = window.scrollY; } };
  const onLost = (e: Event) => { e.preventDefault(); scene = null; };
  const onRestored = () => { if (gl) scene = createScene(gl); sizeDirty = true; };

  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('load', onLoad);
  document.addEventListener('visibilitychange', onVisibility);
  media?.addEventListener?.('change', onMotion);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  void document.fonts?.ready.then(() => { sizeDirty = true; }); // the card is measured with the real fonts

  let ro: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    let headerH = 0;
    ro = new ResizeObserver(() => {
      onResize();
      const header = document.querySelector('header');
      if (header && header.offsetHeight !== headerH) { headerH = header.offsetHeight; sizeDirty = true; }
      // the card is sized by fit(); if its box ever differs from the one the shader knows, rebuild the geometry
      if (card.offsetWidth !== cardBox[2] || card.offsetHeight !== cardBox[3]) sizeDirty = true;
    });
    ro.observe(pin);
    ro.observe(card);
    const header = document.querySelector('header');
    if (header) ro.observe(header);
  }

  let io: IntersectionObserver | undefined;
  if (typeof IntersectionObserver === 'undefined') setVisible(true);
  else {
    io = new IntersectionObserver((entries) => setVisible(Boolean(entries[entries.length - 1]?.isIntersecting)), { rootMargin: '120px 0px' });
    io.observe(stage);
  }

  return () => {
    setVisible(false);
    io?.disconnect();
    ro?.disconnect();
    timers.forEach((id) => window.clearTimeout(id));
    window.removeEventListener('resize', onResize);
    window.removeEventListener('load', onLoad);
    document.removeEventListener('visibilitychange', onVisibility);
    media?.removeEventListener?.('change', onMotion);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    card.style.clipPath = card.style.visibility = '';
    jobs.textContent = '';
    placed.length = 0;
    root.classList.remove('sky-static');
    // The context itself is kept: React StrictMode mounts twice on the same canvas.
    if (gl && scene) destroyScene(gl, scene);
  };
}
