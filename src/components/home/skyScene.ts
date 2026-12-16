// Imperative engine for <SkyHero />. It runs outside React on purpose: it updates every frame.
//
// Why scrolling stays smooth (all four rules matter):
//  1. Zero layout work per frame. Only `clip-path` and `transform` are written, and the only thing read is `scrollY`.
//  2. Geometry (card box, stage offset, scroll travel) is cached in fit() and refreshed by ResizeObserver,
//     never measured with getBoundingClientRect inside the loop.
//  3. Cheaper shader + a resolution governor: if frames take too long the canvas drops its pixel ratio by itself.
//  4. The loop only runs while the section is on screen, and goes fully idle under reduced motion.

// ───────────────────────────── tuning ─────────────────────────────
const SKY_SPEED = 2.4; //        cloud drift at rest (1 = the old, very slow speed)
const SCROLL_BOOST = 0.0016; //  extra drift per px/s of scroll velocity: clouds "rush" when you scroll
const MAX_BOOST = 4; //          cap for that boost (x multiplier on top of SKY_SPEED)
const PARALLAX = 0.5; //         clouds move this fraction of the scrolled distance (depth)
const MAX_DPR = 1.5; //          start resolution cap
const MIN_DPR = 0.75; //         the governor never goes below this
const GROW_END = 0.3; //         scroll progress at which the frame is fully open
const SHRINK_START = 0.78; //    scroll progress at which it starts closing again before the pin releases

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R,M,O;uniform vec4 C;uniform float D,T,G,Z,RG,PR,Y;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm3(vec2 p){float v=0.,a=.5;for(int i=0;i<3;i++){v+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v*1.107;}
float fbm5(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
void main(){
 vec2 P=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/D, S=R/D;
 /* clouds: T is accumulated flow time (faster with scroll), Y is the scroll parallax in px */
 vec2 u=(P-S*.5+vec2(0.,Y))/640.*Z; u.y*=1.35;
 vec2 w=vec2(fbm3(u*1.3+vec2(T*.035,0.)),fbm3(u*1.3+vec2(5.2,T*.028)));
 float f=fbm5(u*1.7+w*1.7+vec2(T*.055,-T*.008));
 float top=1.-P.y/S.y;
 float c=smoothstep(.33,.63,f+(top-.5)*.2);
 vec2 cell=floor(P/1.35);
 float g1=h(cell), g2=n(P/4.5)*.6+n(P/13.)*.4;
 float ink=clamp(c+(g1-.5)*.62+(g2-.5)*.5,0.,1.);
 ink=smoothstep(.08,.92,ink);
 vec3 paper=vec3(.902,.875,.820)+(n(P/70.)-.5)*.035;
 vec3 pale=vec3(.624,.773,.839), sky=vec3(.369,.624,.753), deep=vec3(.259,.522,.682);
 vec3 blue=mix(pale,sky,smoothstep(.25,.75,c+(g2-.5)*.5));
 float dp=0.;
 if(c>.5){dp=smoothstep(.55,.95,fbm3(u*3.1-w+T*.02))*c;}
 blue=mix(blue,deep,dp);
 vec3 col=mix(paper,blue,ink);
 col=mix(col,paper,step(.968,h(cell+17.))*.7*c);
 /* grid that sinks under the card and under the pointer */
 vec2 ctr=C.xy+C.zw*.5, q=P-clamp(P,C.xy+14.,C.xy+C.zw-14.);
 float d=length(q); vec2 dir=q/max(d,.001);
 float sink=exp(-max(d-14.,0.)/(G*1.15));
 vec2 gp=P+dir*sink*G*.72*PR;
 vec2 m=P-M; gp+=m*exp(-dot(m,m)/(G*G*1.7))*.34;
 float rr=length((P-ctr)*vec2(1.,1.15))-RG*620.;
 float ring=exp(-rr*rr/1800.)*step(0.,RG)*max(0.,1.-RG*.6);
 gp+=normalize(P-ctr+.001)*ring*13.;
 vec2 l=abs(fract((gp-O)/G+.5)-.5)*G;
 float line=1.-smoothstep(.45,1.35,min(l.x,l.y));
 col*=1.-.13*exp(-max(d-14.,0.)/38.);
 col=mix(col,vec3(.078,.106,.129),line*.82);
 col=mix(col,vec3(1.),ring*.22);
 col+=(h(cell+floor(3.))-.5)*.045;
 gl_FragColor=vec4(col,1.);
}`;

const CALLS = [
  { ask: 'My AC just stopped and it’s 96° in here.', reply: 'I can have someone out today at 2:30.', job: 'AC repair', when: 'Today 2:30', urgent: true },
  { ask: 'There’s water coming through the kitchen ceiling.', reply: 'A plumber can be there by 4:00.', job: 'Leak repair', when: 'Today 4:00', urgent: true },
  { ask: 'Can someone quote a panel upgrade?', reply: 'Thursday at 10 is open. I’ll book it.', job: 'Panel quote', when: 'Thu 10:00', urgent: false },
  { ask: 'A few shingles blew off last night.', reply: 'We can inspect it tomorrow at 9.', job: 'Roof check', when: 'Fri 9:00', urgent: false },
];
type Call = (typeof CALLS)[number];

const UNIFORMS = ['R', 'M', 'O', 'C', 'D', 'T', 'G', 'Z', 'RG', 'PR', 'Y'] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
type Placed = { el: HTMLElement; l: number; t: number; out: boolean };

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (v: number) => v * v * (3 - 2 * v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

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

function createProgram(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const vs = compile(gl, gl.VERTEX_SHADER, VS);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
  if (!program || !buffer || !vs || !fs) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.deleteShader(vs); // freed together with the program
  gl.deleteShader(fs);
  gl.bindAttribLocation(program, 0, 'p');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[SkyHero] shader link failed', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(UNIFORMS.map((k) => [k, gl.getUniformLocation(program, k)])) as Uniforms;
  return { program, buffer, u };
}

/** Starts the scene inside `root` and returns a cleanup function. `isPaused` is read on every frame. */
export function mountSkyScene(root: HTMLElement, isPaused: () => boolean): () => void {
  const $ = <T extends Element = HTMLElement>(name: string) => root.querySelector(`[data-sky="${name}"]`) as T;
  const stage = $('stage'), pin = $('pin'), frame = $('frame'), card = $('card'), jobs = $('jobs');
  const quote = $('quote'), kind = $('kind'), button = $<HTMLButtonElement>('pause');
  const canvas = $<HTMLCanvasElement>('canvas');
  const steps = Array.from(root.querySelectorAll<HTMLLIElement>('.sky-steps li'));

  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const isStill = () => Boolean(media?.matches) || /^(reduce|stop)$/.test(document.documentElement.dataset.motion ?? '');

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false });
  let scene = gl ? createProgram(gl) : null;
  if (!scene) root.classList.add('sky-static'); // CSS fallback: flat paper + grid, the card still works

  // layout cache (refreshed in fit(), never in the frame loop)
  let W = 0, H = 0, D = 0, G = 100, OX = 0, OY = 0, cw = 0, ch = 0;
  let skyTop = 68, stageTop = 0, travel = 0;
  // animation state
  let time = 0, flow = 0, clock = 0, callIndex = 0, step = -1, ringAt = -9, press = 1, k = 0;
  let mx = -999, my = -999, px = -999, py = -999;
  let lastY = window.scrollY, scrollSpeed = 0;
  let raf = 0, last = 0, visible = false, sizeDirty = true, dirty = true, wasStill = false;
  let ema = 16.7, slowFrames = 0;
  let lastClip = '', lastCard = '', lastBtn = '';
  const placed: Placed[] = [];
  const timers = new Set<number>();

  function resizeCanvas() {
    canvas.width = Math.max(1, Math.round(W * D));
    canvas.height = Math.max(1, Math.round(H * D));
    gl?.viewport(0, 0, canvas.width, canvas.height);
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
    G = Math.round(W < 700 ? W / 4.6 : Math.max(78, Math.min(112, W / 13)));
    OX = (W / 2) % G;
    OY = (H / 2) % G;
    cw = card.offsetWidth;
    ch = card.offsetHeight;
    travel = Math.max(0, stage.offsetHeight - pin.offsetHeight);
    stageTop = stage.getBoundingClientRect().top + window.scrollY;
    jobs.textContent = '';
    placed.length = 0;
    lastClip = lastCard = lastBtn = '';
    sizeDirty = false;
  }

  /** The card is always centred in the frame, so its box is pure arithmetic (no DOM read). */
  const cardBox = (s: number) => ({ l: (W - cw * s) / 2, t: (H - ch * s) / 2, w: cw * s, h: ch * s });

  /** Drops the booked job into a free calendar cell that does not touch the card or another job. */
  function book(call: Call) {
    const narrow = W < 700, side = W * (narrow ? 0.07 : 0.08), m = G * (narrow ? 0.15 : 0.7); // phones: a wide margin would leave no free cell
    const cb = cardBox(narrow ? 1 : 1.1);
    const free: { l: number; t: number; w: number }[] = [];
    for (let l = OX - G * Math.ceil(OX / G); l < W; l += G) {
      for (let t = OY - G * Math.ceil(OY / G); t < H; t += G) {
        const w = narrow ? G * 2 : G;
        if (l < side || l + w > W - side || t < H * 0.06 || t + G > H * 0.9) continue;
        if (l < cb.l + cb.w + m && l + w > cb.l - m && t < cb.t + cb.h + m && t + G > cb.t - m) continue;
        if (placed.some((p) => Math.abs(p.l - l) < G * 1.9 && Math.abs(p.t - t) < G * 1.9)) continue;
        free.push({ l, t, w });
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
    Object.assign(el.style, { left: `${slot.l + 1}px`, top: `${slot.t + 1}px`, width: `${slot.w - 2}px`, height: `${G - 2}px` });
    jobs.append(el);
    placed.push({ el, l: slot.l, t: slot.t, out: false });
    const live = placed.filter((p) => !p.out);
    const oldest = live[0];
    if (oldest && live.length > (narrow ? 2 : 5)) {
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

  function say(text: string, from: number) {
    const full = `“${text}”`;
    const shown = full.slice(0, Math.max(0, Math.floor((clock - from) * 38)));
    if (quote.textContent !== shown) quote.textContent = shown;
    card.classList.toggle('talk', shown.length < full.length);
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
    if (step < 2 && clock > 0.3) say(call.ask, 0.3);
    if (clock > 2.6 && step < 2) { step = 2; steps[1]!.className = call.urgent ? 'on hot' : 'on'; }
    if (step >= 2) say(call.reply, 2.6);
    if (clock > 4.6 && step < 3) { step = 3; steps[2]!.className = 'on'; book(call); ringAt = time; }
    if (clock > 7.2) { clock = 0; step = -1; callIndex++; }
  }

  function draw(now: number) {
    raf = requestAnimationFrame(draw);
    const rawDt = now - last;
    last = now;
    const dt = clamp(rawDt / 1000, 0.001, 0.05);
    if (sizeDirty) fit();
    const still = isStill(), paused = isPaused();

    // ── scroll → progress through the pinned stage (only scrollY is read; no layout)
    const sy = window.scrollY;
    const scrolled = sy + skyTop - stageTop;
    const p = travel > 0 ? clamp(scrolled / travel) : 0;
    const grow = ease(clamp(p / GROW_END));
    const out = ease(clamp((p - SHRINK_START) / (1 - SHRINK_START)));
    const target = still ? 0 : grow * (1 - out);
    k += (target - k) * (1 - Math.exp(-dt * 10));
    if (Math.abs(target - k) < 0.0005) k = target;
    scrollSpeed += (Math.abs(sy - lastY) / dt - scrollSpeed) * (1 - Math.exp(-dt * 5));
    lastY = sy;

    // ── frame, card and button: transform / clip-path only, written only when the value changed
    const wide = W >= 700;
    const clip = `inset(${mix(wide ? 3 : 1.5, 0, k).toFixed(3)}% ${mix(wide ? 8 : 4, 0, k).toFixed(3)}% round ${mix(22, 0, k).toFixed(2)}px)`;
    if (clip !== lastClip) { frame.style.clipPath = clip; lastClip = clip; }
    const s = mix(0.9, wide ? 1.1 : 1, k);
    const cardTf = `translate(-50%,-50%) scale(${s.toFixed(4)})`;
    if (cardTf !== lastCard) { card.style.transform = cardTf; lastCard = cardTf; }
    const btnTf = `translate3d(${(-mix(W * (wide ? 0.08 : 0.04), 0, k)).toFixed(1)}px,${(-mix(H * (wide ? 0.03 : 0.015), 0, k)).toFixed(1)}px,0)`;
    if (btnTf !== lastBtn) { button.style.transform = btnTf; lastBtn = btnTf; }

    // ── story + clock
    if (still) {
      if (step !== 3) {
        step = 3;
        quote.textContent = `“${CALLS[0]!.reply}”`;
        kind.textContent = 'Emergency flagged';
        steps.forEach((li) => { li.className = 'on'; });
        card.classList.remove('talk');
      }
    } else if (paused) {
      card.classList.remove('talk');
    } else {
      time += dt;
      flow += dt * SKY_SPEED * (1 + Math.min(MAX_BOOST, scrollSpeed * SCROLL_BOOST)); // scrolling makes the sky rush
      advanceCall(dt);
    }

    // Under reduced motion nothing changes between frames: draw once, then stay idle.
    const needsDraw = !still || dirty || !wasStill;
    wasStill = still;
    if (!needsDraw) return;
    dirty = false;

    if (mx > -900 && !still) {
      const a = 1 - Math.exp(-dt * 6.5);
      px += (mx - px) * a;
      py += (my - py) * a;
    }
    if (!gl || !scene) return;

    // ── resolution governor: if frames are consistently slow, render fewer pixels (never visible as a jump)
    if (!still && !paused && rawDt < 120) {
      ema += (rawDt - ema) * 0.1;
      slowFrames = ema > 22 ? slowFrames + 1 : 0;
      if (slowFrames > 40 && D > MIN_DPR + 0.01) {
        D = Math.max(MIN_DPR, D - 0.15);
        resizeCanvas();
        slowFrames = 0;
        ema = 16.7;
      }
    }

    const age = time - ringAt, box = cardBox(s), { u } = scene;
    press = 1 + (age < 1 ? Math.sin(age * 9) * Math.exp(-age * 4) * 0.3 : 0);
    gl.uniform2f(u.R, canvas.width, canvas.height);
    gl.uniform2f(u.M, px, py);
    gl.uniform2f(u.O, OX, OY);
    gl.uniform4f(u.C, box.l, box.t, box.w, box.h);
    gl.uniform1f(u.D, D);
    gl.uniform1f(u.T, still ? 8 : flow + 8);
    gl.uniform1f(u.G, G);
    gl.uniform1f(u.Z, mix(1.22, 0.94, k));
    gl.uniform1f(u.RG, still || age > 1.6 ? -1 : age);
    gl.uniform1f(u.PR, press);
    gl.uniform1f(u.Y, still ? 0 : clamp(scrolled, 0, travel * 1.3) * PARALLAX);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return; // a finger is for scrolling, never for steering the grid
    const r = frame.getBoundingClientRect();
    mx = e.clientX - r.left;
    my = e.clientY - r.top;
    if (px < -900) { px = mx; py = my; }
  };
  const onLeave = () => { mx = px = -999; my = py = -999; };
  const onResize = () => { if (pin.clientWidth !== W || pin.clientHeight !== H) sizeDirty = true; };
  const onLoad = () => { sizeDirty = true; }; // fonts / images may have moved the stage
  const onMotion = () => { dirty = true; };
  const onVisibility = () => { if (!document.hidden) { last = performance.now(); lastY = window.scrollY; } };
  const onLost = (e: Event) => { e.preventDefault(); scene = null; };
  const onRestored = () => { if (gl) scene = createProgram(gl); sizeDirty = true; };

  frame.addEventListener('pointermove', onMove, { passive: true });
  frame.addEventListener('pointerleave', onLeave);
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('load', onLoad);
  document.addEventListener('visibilitychange', onVisibility);
  media?.addEventListener?.('change', onMotion);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  let ro: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    let headerH = 0;
    ro = new ResizeObserver(() => {
      onResize();
      const header = document.querySelector('header');
      if (header && header.offsetHeight !== headerH) { headerH = header.offsetHeight; sizeDirty = true; }
      // the quote can wrap onto another line: keep the cached card size in sync without rebuilding the scene
      if (card.offsetWidth !== cw || card.offsetHeight !== ch) { cw = card.offsetWidth; ch = card.offsetHeight; dirty = true; }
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
    frame.removeEventListener('pointermove', onMove);
    frame.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('load', onLoad);
    document.removeEventListener('visibilitychange', onVisibility);
    media?.removeEventListener?.('change', onMotion);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    jobs.textContent = '';
    placed.length = 0;
    root.classList.remove('sky-static');
    // The context itself is kept: React StrictMode mounts twice on the same canvas.
    if (gl && scene) { gl.deleteProgram(scene.program); gl.deleteBuffer(scene.buffer); }
  };
}
