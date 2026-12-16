// Imperative engine for <SkyHero />. It runs outside React on purpose: it updates every frame.

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform vec2 R,M,O;uniform vec4 C;uniform float D,T,G,Z,RG,PR;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
void main(){
 vec2 P=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/D, S=R/D;
 /* clouds */
 vec2 u=(P-S*.5)/640.*Z; u.y*=1.35;
 vec2 w=vec2(fbm(u*1.3+vec2(T*.035,0.)),fbm(u*1.3+vec2(5.2,T*.028)));
 float f=fbm(u*1.7+w*1.7+vec2(T*.055,-T*.008));
 float top=1.-P.y/S.y;
 float c=smoothstep(.33,.63,f+(top-.5)*.2);
 vec2 cell=floor(P/1.35);
 float g1=h(cell), g2=n(P/4.5)*.6+n(P/13.)*.4;
 float ink=clamp(c+(g1-.5)*.62+(g2-.5)*.5,0.,1.);
 ink=smoothstep(.08,.92,ink);
 vec3 paper=vec3(.902,.875,.820)+(n(P/70.)-.5)*.035;
 vec3 pale=vec3(.624,.773,.839), sky=vec3(.369,.624,.753), deep=vec3(.259,.522,.682);
 vec3 blue=mix(pale,sky,smoothstep(.25,.75,c+(g2-.5)*.5));
 blue=mix(blue,deep,smoothstep(.55,.95,fbm(u*3.1-w+T*.02))*c);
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

const UNIFORMS = ['R', 'M', 'O', 'C', 'D', 'T', 'G', 'Z', 'RG', 'PR'] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => v * v * (3 - 2 * v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function createProgram(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  if (!program || !buffer) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader); // freed together with the program
  }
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

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  let scene = gl ? createProgram(gl) : null;

  let W = 0, H = 0, D = 1, G = 100, OX = 0, OY = 0, sizeDirty = true;
  let time = 0, clock = 0, callIndex = 0, step = -1, ringAt = -9, press = 1, k = 0;
  let mx = -999, my = -999, px = -999, py = -999;
  let raf = 0, last = 0, visible = false;
  const timers = new Set<number>();

  function fit() {
    const header = document.querySelector('header');
    if (header) root.style.setProperty('--sky-top', `${header.offsetHeight}px`);
    W = pin.clientWidth;
    H = pin.clientHeight;
    D = Math.min(window.devicePixelRatio || 1, 1.6);
    canvas.width = Math.round(W * D);
    canvas.height = Math.round(H * D);
    gl?.viewport(0, 0, canvas.width, canvas.height);
    G = Math.round(W < 700 ? W / 4.6 : Math.max(78, Math.min(112, W / 13)));
    OX = (W / 2) % G;
    OY = (H / 2) % G;
    jobs.textContent = '';
    sizeDirty = false;
  }

  /** Drops the booked job into a free calendar cell that does not touch the card or another job. */
  function book(call: Call) {
    const fr = frame.getBoundingClientRect(), cr = card.getBoundingClientRect();
    const narrow = W < 700, side = W * (narrow ? 0.07 : 0.08), m = G * (narrow ? 0.15 : 0.7); // phones: a wide margin would leave no free cell
    const booked = Array.from(jobs.children) as HTMLElement[];
    const free: { l: number; t: number; w: number }[] = [];
    for (let l = OX - G * Math.ceil(OX / G); l < W; l += G) {
      for (let t = OY - G * Math.ceil(OY / G); t < H; t += G) {
        const w = narrow ? G * 2 : G;
        if (l < side || l + w > W - side || t < H * 0.06 || t + G > H * 0.9) continue;
        if (l < cr.right - fr.left + m && l + w > cr.left - fr.left - m && t < cr.bottom - fr.top + m && t + G > cr.top - fr.top - m) continue;
        if (booked.some((e) => Math.abs(e.offsetLeft - l) < G * 1.9 && Math.abs(e.offsetTop - t) < G * 1.9)) continue;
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
    const live = jobs.querySelectorAll('.sky-job:not(.out)');
    const oldest = live[0];
    if (live.length > (narrow ? 2 : 5) && oldest) {
      oldest.classList.add('out');
      const id = window.setTimeout(() => { timers.delete(id); oldest.remove(); }, 700);
      timers.add(id);
    }
  }

  function say(text: string, from: number) {
    const full = `“${text}”`;
    const shown = full.slice(0, Math.max(0, Math.floor((clock - from) * 34)));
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
    if (clock > 0.4 && step < 1) { step = 1; steps[0]!.className = 'on'; }
    if (step < 2 && clock > 0.4) say(call.ask, 0.4);
    if (clock > 2.8 && step < 2) { step = 2; steps[1]!.className = call.urgent ? 'on hot' : 'on'; }
    if (step >= 2) say(call.reply, 2.8);
    if (clock > 5 && step < 3) { step = 3; steps[2]!.className = 'on'; book(call); ringAt = time; }
    if (clock > 8) { clock = 0; step = -1; callIndex++; }
  }

  function draw(now: number) {
    raf = requestAnimationFrame(draw);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    if (sizeDirty) fit();
    const still = isStill(), paused = isPaused();

    // Scroll: the frame grows on the way in and shrinks on the way out.
    const r = stage.getBoundingClientRect(), vh = window.innerHeight;
    const startTop = r.top + window.scrollY;
    const grow = clamp((startTop - r.top) / Math.max(1, startTop + vh * 0.35));
    const out = clamp((vh * 0.85 - r.bottom + vh * 0.15) / (vh * 0.8));
    const target = still ? 0 : ease(grow) * (1 - ease(out));
    k += (target - k) * Math.min(1, dt * 9);
    const wide = W >= 700;
    frame.style.clipPath = `inset(${mix(wide ? 3 : 1.5, 0, k)}% ${mix(wide ? 8 : 4, 0, k)}% round ${mix(22, 0, k)}px)`;
    card.style.transform = `translate(-50%,-50%) scale(${mix(0.9, wide ? 1.1 : 1, k).toFixed(4)})`;
    button.style.right = `${mix(W * (wide ? 0.08 : 0.04) + 14, 14, k)}px`;
    // On phones the sticky "Start free trial" bar covers the bottom edge, so the button sits above it.
    button.style.bottom = `${mix(H * (wide ? 0.03 : 0.015) + 14, 14, k) + (wide ? 0 : 76)}px`;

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
      advanceCall(dt);
    }

    if (mx > -900) { px += (mx - px) * 0.1; py += (my - py) * 0.1; }
    if (!gl || !scene) return;
    const fr = frame.getBoundingClientRect(), cr = card.getBoundingClientRect(), age = time - ringAt;
    press = 1 + (age < 1 ? Math.sin(age * 9) * Math.exp(-age * 4) * 0.3 : 0);
    const { u } = scene;
    gl.uniform2f(u.R, canvas.width, canvas.height);
    gl.uniform2f(u.M, px, py);
    gl.uniform2f(u.O, OX, OY);
    gl.uniform4f(u.C, cr.left - fr.left, cr.top - fr.top, cr.width, cr.height);
    gl.uniform1f(u.D, D);
    gl.uniform1f(u.T, still ? 8 : time + 8);
    gl.uniform1f(u.G, G);
    gl.uniform1f(u.Z, mix(1.22, 0.94, k));
    gl.uniform1f(u.RG, still || age > 1.6 ? -1 : age);
    gl.uniform1f(u.PR, press);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // The loop only runs while the section is on screen (background tabs are already throttled by rAF).
  function setVisible(next: boolean) {
    if (next === visible) return;
    visible = next;
    if (next) { last = performance.now(); raf = requestAnimationFrame(draw); }
    else cancelAnimationFrame(raf);
  }

  const onMove = (e: PointerEvent) => {
    const r = frame.getBoundingClientRect();
    mx = e.clientX - r.left;
    my = e.clientY - r.top;
    if (px < -900) { px = mx; py = my; }
  };
  const onLeave = () => { mx = px = -999; my = py = -999; };
  const onResize = () => { if (pin.clientWidth !== W || pin.clientHeight !== H) sizeDirty = true; };
  const onLost = (e: Event) => { e.preventDefault(); scene = null; };
  const onRestored = () => { if (gl) scene = createProgram(gl); sizeDirty = true; };

  frame.addEventListener('pointermove', onMove);
  frame.addEventListener('pointerleave', onLeave);
  window.addEventListener('resize', onResize);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  let io: IntersectionObserver | undefined;
  if (typeof IntersectionObserver === 'undefined') setVisible(true);
  else {
    io = new IntersectionObserver((entries) => setVisible(Boolean(entries[entries.length - 1]?.isIntersecting)));
    io.observe(stage);
  }

  return () => {
    setVisible(false);
    io?.disconnect();
    timers.forEach((id) => window.clearTimeout(id));
    frame.removeEventListener('pointermove', onMove);
    frame.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    jobs.textContent = '';
    // The context itself is kept: React StrictMode mounts twice on the same canvas.
    if (gl && scene) { gl.deleteProgram(scene.program); gl.deleteBuffer(scene.buffer); }
  };
}
