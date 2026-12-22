import { useEffect, useRef, useState } from 'react';
import { PlayButton, useAuthReducedMotion, usePlayState } from './AuthPanels';

/* ------------------------------------------------------------------ */
/*  Kaleidoscope — WebGL2 animated background for ALL login screens.   */
/*  Exported under the name LoginVideoPanel so AuthShell (desktop arch */
/*  panel + phone/tablet banner) and AuthShowcase use it unchanged.    */
/*  Source: kaleidoscope.html (shaders copied verbatim).               */
/* ------------------------------------------------------------------ */

const VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const GEN_FS = `#version 300 es
precision highp float;
precision highp int;
uniform int uScene;
in vec2 vUv;
out vec4 fragColor;

const float PI  = 3.14159265359;
const float TAU = 6.28318530718;

float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2  hash22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
mat2  rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// value noise, periodic with period P (use P = 1024. for "local" noise)
float vn(vec2 p, float P){
  vec2 i = floor(p), f = fract(p);
  f = f*f*f*(f*(f*6.-15.)+10.);
  float a = hash21(mod(i, P)), b = hash21(mod(i+vec2(1,0), P));
  float c = hash21(mod(i+vec2(0,1), P)), d = hash21(mod(i+vec2(1,1), P));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p, float P){
  float s = 0., a = .5;
  for(int i=0;i<5;i++){ s += a*vn(p,P); p *= 2.; P *= 2.; a *= .5; }
  return s / .96875;
}

// periodic voronoi: returns distance to nearest cell border, vector to cell centre, cell id
float voro(vec2 x, float P, out vec2 id, out vec2 toC){
  vec2 n = floor(x), f = fract(x);
  vec2 mg = vec2(0), mr = vec2(0); float md = 8.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 g = vec2(i,j);
    vec2 o = .12 + .76*hash22(mod(n+g, P));
    vec2 r = g + o - f; float d = dot(r,r);
    if(d < md){ md = d; mr = r; mg = g; }
  }
  md = 8.;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){
    vec2 g = mg + vec2(i,j);
    vec2 o = .12 + .76*hash22(mod(n+g, P));
    vec2 r = g + o - f;
    if(dot(mr-r, mr-r) > 1e-5) md = min(md, dot(.5*(mr+r), normalize(r-mr)));
  }
  id = mod(n+mg, P); toC = mr;
  return md;
}

float polyR(float ang, float n, float rad){ // regular n-gon radius at angle
  float a = TAU/n;
  return rad * cos(a*.5) / cos(mod(ang, a) - a*.5);
}

// ------------------------------------------------------------------ 0: blue flowers on orange
vec3 sceneFlowers(vec2 uv){
  const float P = 7.;
  vec2 p = uv*P;
  float n = fbm(uv*5., 5.);
  vec3 col = mix(vec3(1.0,.60,.03), vec3(.99,.76,.14), smoothstep(.35,.72,n));
  col *= .92 + .14*fbm(uv*14., 14.);
  vec2 ci = floor(p);
  float bz = -1.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 c = ci + vec2(i,j), w = mod(c, P);
    vec2 h = hash22(w);
    float ty = hash21(w+7.7), zz = hash21(w+11.3), h4 = hash21(w+3.1);
    vec2 d = p - (c + .5 + (h-.5)*.55);
    float r = length(d);
    float ang = atan(d.y,d.x) + h4*TAU;
    vec3 fc; float m = 0.;
    if(ty < .76){
      float s = .62 + .30*hash21(w+1.9);
      float k = abs(cos(2.5*ang));
      float R = s*(.46 + .54*pow(k, .85)) * (1. + .05*cos(15.*ang));
      m = smoothstep(R, R-.03, r);
      float t = r/R;
      fc = mix(vec3(.64,.84,1.), vec3(.04,.19,.66), smoothstep(.22,.98,t));
      vec2 dd = vec2(cos(ang), sin(ang));
      float fib = vn(dd*6. + r*.8 + w*9., 1024.)*.6 + vn(dd*13. + r*1.4, 1024.)*.4;
      fc *= .78 + .42*fib;
      fc *= .70 + .30*smoothstep(0., .45, k);                    // dark notch between petals
      fc = mix(fc, vec3(.78,.90,1.), smoothstep(.80,1.,t)*.55*smoothstep(.2,.8,k)); // pale tips
      float Rc = s*.25*(1. + .12*cos(5.*ang));
      float mc = smoothstep(Rc, Rc-.035, r);
      vec3 yel = mix(vec3(1.,.80,.12), vec3(1.,.58,.04), clamp(r/Rc,0.,1.));
      fc = mix(fc, vec3(.55,.8,1.), smoothstep(Rc*1.5, Rc, r)*.35*(1.-mc));
      fc = mix(fc, yel, mc);
    } else if(ty < .86){
      float rad = .40 + .16*hash21(w+5.3);
      float R = polyR(ang, 6., rad);
      m = smoothstep(R, R-.03, r);
      float t = r/R;
      fc = mix(vec3(.015,.07,.40), vec3(.10,.30,.78), smoothstep(.25,1.,t));
      fc = mix(fc, vec3(.03,.10,.45), smoothstep(.86,1.,t));
      fc += .05*smoothstep(.05,0., abs(mod(ang, PI/3.) - PI/6.)) * (1.-t);
    } else {
      float s = .18 + .1*hash21(w+2.2);
      float R = polyR(ang+PI/2., 3., s);
      m = smoothstep(R, R-.03, r);
      fc = mix(vec3(1.,.75,.2), vec3(.45,.65,.95), smoothstep(.0,1.,r/R));
    }
    if(m > 0. && zz >= bz){ col = mix(col, fc, m); bz = zz; }
  }
  return col;
}

// ------------------------------------------------------------------ 1,2: radial fibre cells
vec3 sceneFibers(vec2 uv, bool blue){
  const float P = 5.;
  vec2 id, toC; float md = voro(uv*P, P, id, toC);
  vec2 d = -toC; float r = length(d);
  vec2 dir = d / max(r, 1e-4);
  float hh = hash21(id);
  vec2 q = dir*(3.5 + 3.*hash21(id+2.)) + id*17.;
  float f = .55*vn(q + r*1.1, 1024.) + .30*vn(q*2.1 + r*1.8 + 4., 1024.) + .15*vn(q*4.3 + r*3. + 9., 1024.);
  f = clamp((f - .25)*1.6, 0., 1.);
  vec3 deep, mid, light;
  if(blue){ deep = vec3(.02,.09,.40); mid = vec3(.13,.31,.74); light = vec3(.64,.70,.98); }
  else    { deep = vec3(.20,.05,.36); mid = vec3(.48,.24,.68); light = vec3(.80,.62,.94); }
  vec3 col = mix(mix(deep, mid, smoothstep(.15,.5,f)), light, smoothstep(.5,.9,f));
  col = mix(col, light, .35*smoothstep(.15,.45,r)*(1.-smoothstep(.45,.78,r)));
  col *= mix(.55, 1., smoothstep(.01,.22,r));
  float e = 1. - smoothstep(0., .06, md);
  col = mix(col, deep*.75, e*.55);
  col += (blue? vec3(.10,.10,.2):vec3(.14,.08,.2)) * (1. - smoothstep(0., .012, md));

  if(!blue){
    if(hh > .60){
      float base = hash21(id+8.)*TAU;
      for(int k=0;k<3;k++){
        vec2 l = rot(-(base + float(k)*TAU/3.)) * d;
        float L = .62;
        float x = l.x/L;
        float w = .13*pow(max(sin(PI*clamp(x,0.,1.)), 0.), .8);
        float m = step(0.,x)*step(x,1.)*smoothstep(w, w*.65, abs(l.y)) * smoothstep(0.,.04,md);
        vec3 lc = mix(vec3(.0,.58,.60), vec3(.03,.28,.38), abs(l.y)/max(w,1e-3)*.8 + x*.3);
        lc += .12*smoothstep(.015,0.,abs(l.y));
        col = mix(col, lc, m);
      }
    }
  } else if(hh > .66){
    float ang = atan(d.y,d.x);
    float R = polyR(ang + PI/2., 3., .20);
    float m = smoothstep(R, R-.03, r);
    vec3 tc = mix(vec3(.80,.68,.96), vec3(.46,.42,.86), smoothstep(0.,1.,r/R));
    col = mix(col, tc, m*.9);
  }
  return col;
}

// ------------------------------------------------------------------ cell helpers
vec3 cellBase(vec2 uv, float P, vec3 dark, vec3 mid, vec3 light, vec3 edgeCol, float lowF, float edgeW){
  vec2 id, toC; float md = voro(uv*P, P, id, toC);
  float r = length(toC);
  float hv = hash21(id);
  float low = fbm(uv*lowF, lowF);
  float tone = clamp(low*1.7 - .35 + (hv-.5)*.55, 0., 1.);
  vec3 col = mix(dark, mid, smoothstep(.15,.55,tone));
  col = mix(col, light, smoothstep(.55,.98,tone));
  col *= .88 + .24*vn(uv*P*12., 1024.);
  col = mix(col, col*.68, smoothstep(.035,0.,abs(r-.24))*.55);   // nucleus ring
  col *= mix(.8, 1.08, smoothstep(0.,.5,r));
  float e = 1. - smoothstep(edgeW*.4, edgeW, md);
  col = mix(col, edgeCol*(.82+.3*hv), e*.92);
  return col;
}

// ------------------------------------------------------------------ 3: teal cells
vec3 sceneTeal(vec2 uv){
  vec3 col = cellBase(uv, 26., vec3(0.,.24,.29), vec3(.10,.48,.50), vec3(.52,.79,.74), vec3(.86,.97,.88), 3., .05);
  float lowP = fbm(uv*3. + vec2(.37,.11), 3.);
  vec2 id, toC; voro(uv*26., 26., id, toC);
  float bp = smoothstep(.62,.70,lowP);
  vec3 bl = mix(vec3(.18,.28,.78), vec3(.58,.72,.97), hash21(id+4.));
  vec3 base = col;
  col = mix(col, bl*(.55+.7*(base.g)), bp*.85);
  return col;
}

// ------------------------------------------------------------------ small ornaments (grid layers)
float butterfly(vec2 d, float s, out vec3 body){
  vec2 a = vec2(abs(d.x), d.y)/s;
  vec2 e = rot(-.5) * (a - vec2(.11,.02));
  float w = smoothstep(1., .85, length(e/vec2(.14,.075)));
  vec2 e2 = rot(.5) * (a - vec2(.10,-.05));
  w = max(w, smoothstep(1., .85, length(e2/vec2(.10,.06))));
  float bd = smoothstep(1., .8, length(vec2(a.x/.025, (a.y)/.12)));
  body = vec3(.05,.03,.12);
  return max(w, bd);
}

// ------------------------------------------------------------------ 4: pink cells + yellow stars + lilac butterflies
vec3 scenePink(vec2 uv){
  vec3 col = cellBase(uv, 22., vec3(.36,.01,.18), vec3(.78,.07,.37), vec3(1.,.42,.62), vec3(1.,.76,.84), 4., .045);
  // soft light rosettes
  float rs = fbm(uv*4.+vec2(2.,9.), 4.);
  col = mix(col, col + vec3(.15,.12,.12), smoothstep(.55,.8,rs)*.6);
  // dark triangular pockets with lilac flower
  {
    const float G = 4.; vec2 p = uv*G, ci = floor(p);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 c = ci + vec2(i,j), w = mod(c,G);
      if(hash21(w+.5) < .8) continue;
      vec2 d = p - (c + .5 + (hash22(w)-.5)*.4);
      float ang = atan(d.y,d.x) + hash21(w+3.)*TAU, r = length(d);
      float R = polyR(ang, 3., .34);
      float m = smoothstep(R, R-.03, r);
      col = mix(col, vec3(.03,.0,.04), m);
      vec3 fl = vec3(.60,.62,.95)*(.65+.5*(1.-r/R));
      float k = abs(cos(1.5*ang));
      float Rf = .12*(.6+.4*pow(k,.6));
      col = mix(col, fl, smoothstep(Rf, Rf-.02, r)*m);
    }
  }
  // yellow stars
  {
    const float G = 5.; vec2 p = uv*G, ci = floor(p);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 c = ci + vec2(i,j), w = mod(c,G);
      if(hash21(w+1.7) < .62) continue;
      vec2 d = p - (c + .5 + (hash22(w+2.)-.5)*.5);
      float ang = atan(d.y,d.x) + hash21(w+9.)*TAU, r = length(d);
      float s = .30 + .12*hash21(w+4.4);
      float R = s*(.42 + .58*pow(abs(cos(2.5*ang)), 1.6));
      float m = smoothstep(R, R-.025, r);
      vec3 yc = mix(vec3(.80,.82,.12), vec3(.98,.86,.28), smoothstep(.0,.9,r/R));
      yc *= .9 + .2*vn(uv*300., 1024.);
      col = mix(col, yc, m*.95);
    }
  }
  // lilac butterflies
  {
    const float G = 9.; vec2 p = uv*G, ci = floor(p);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 c = ci + vec2(i,j), w = mod(c,G);
      if(hash21(w+6.1) < .72) continue;
      vec2 d = p - (c + .5 + (hash22(w+5.)-.5)*.5);
      d = rot(hash21(w+1.)*TAU) * d;
      vec3 b; float m = butterfly(d, 1.15, b);
      vec3 wc = mix(vec3(.46,.52,.90), vec3(.72,.76,1.), smoothstep(.0,.3,abs(d.x)));
      col = mix(col, mix(wc, b, step(abs(d.x), .03)), m);
    }
  }
  return col;
}

// ------------------------------------------------------------------ 5: black field, pink hexagons, lilac flowers
vec3 sceneNight(vec2 uv){
  vec3 col = vec3(.015,.0,.025) + .02*fbm(uv*8., 8.);
  // coral butterflies + yellow dots
  {
    const float G = 11.; vec2 p = uv*G, ci = floor(p);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 c = ci + vec2(i,j), w = mod(c,G);
      float t = hash21(w+2.5);
      if(t < .35) continue;
      vec2 d = p - (c + .5 + (hash22(w+7.)-.5)*.8);
      if(t > .9){
        col = mix(col, vec3(.98,.80,.12), smoothstep(.07,.04,length(d)));
        continue;
      }
      d = rot(hash21(w+1.)*TAU) * d;
      vec3 b; float m = butterfly(d, .85, b);
      vec3 wc = mix(vec3(.95,.38,.34), vec3(.78,.22,.30), smoothstep(0.,.25,abs(d.x)));
      wc *= .8 + .3*vn(d*30., 1024.);
      col = mix(col, mix(wc, b, step(abs(d.x),.025)), m);
    }
  }
  // lilac flowers
  {
    const float G = 15.; vec2 p = uv*G, ci = floor(p);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 c = ci + vec2(i,j), w = mod(c,G);
      float t = hash21(w+.9);
      if(t < .45) continue;
      vec2 d = p - (c + .5 + (hash22(w+3.)-.5)*.7);
      float r = length(d);
      float ang = atan(d.y,d.x) + hash21(w+4.)*TAU;
      float s = .30 + .22*hash21(w+6.);
      float k = abs(cos(2.5*ang));
      float R = s*(.38 + .62*pow(k,.35));
      float m = smoothstep(R, R-.04, r);
      float tt = r/R;
      vec3 fc = mix(vec3(.80,.74,1.), vec3(.40,.34,.78), smoothstep(.2,1.,tt));
      fc *= .85 + .3*vn(vec2(cos(ang),sin(ang))*4. + r*3. + w, 1024.);
      fc = mix(fc, vec3(.12,.06,.22), smoothstep(.28,.0,tt)*.9);
      fc = mix(fc, vec3(.25,.18,.5), smoothstep(.02,.0,abs(tt-.28)) * .6);
      col = mix(col, fc, m);
    }
  }
  // pink hexagonal discs
  {
    const float G = 3.; vec2 p = uv*G, ci = floor(p);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 c = ci + vec2(i,j), w = mod(c,G);
      vec2 d = p - (c + .5 + (hash22(w+1.5)-.5)*.35);
      float r = length(d);
      float ang = atan(d.y,d.x) + .3;
      float R = polyR(ang, 6., .44);
      float m = smoothstep(R, R-.012, r);
      if(m <= 0.) continue;
      vec3 pc = cellBase(uv + w*.013, 30., vec3(.62,.05,.32), vec3(.98,.26,.56), vec3(1.,.62,.78), vec3(1.,.85,.90), 6., .05);
      pc *= mix(1.15, .70, smoothstep(.3,1.,r/R));
      pc = mix(pc, vec3(.95,.45,.55), smoothstep(.07,.0,abs(r/R-.92))*.5);
      col = mix(col, pc, m);
    }
  }
  return col;
}

void main(){
  vec2 uv = vUv;
  vec3 c;
  if(uScene == 0) c = sceneFlowers(uv);
  else if(uScene == 1) c = sceneFibers(uv, false);
  else if(uScene == 2) c = sceneFibers(uv, true);
  else if(uScene == 3) c = sceneTeal(uv);
  else if(uScene == 4) c = scenePink(uv);
  else c = sceneNight(uv);
  c += (hash21(gl_FragCoord.xy) - .5) / 255.;   // dither to avoid banding
  fragColor = vec4(clamp(c, 0., 1.), 1.);
}`;

const MAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec2  uRes;
uniform sampler2DArray uTex;
uniform vec3  uLayer;      // layerA, layerB, mix
uniform vec4  uWinA, uWinB; // centre.xy, rotation, scale (uv per triangle side)
uniform vec2  uSide;        // triangle side in screen-heights (A, B)
uniform float uTexSize;
uniform vec2  uShift;       // lattice drift
uniform float uRaw;         // >=0: show that source layer flat (debug)
in vec2 vUv;
out vec4 o;

vec2 foldTri(vec2 p){
  const float H = .8660254;
  const vec2 n1 = vec2(-H, -.5), n2 = vec2(H, -.5);
  vec2 c = vec2(dot(p,n1), dot(p,n2)) / H;
  for(int k=0;k<2;k++){
    float n = floor(c.x*.5); c.x -= 2.*n; c.y += n;
    n = floor(c.y*.5);       c.y -= 2.*n; c.x += n;
  }
  for(int k=0;k<12;k++){
    if(c.x < 0.)       c = vec2(-c.x, c.y + c.x);
    if(c.y < 0.)       c = vec2(c.x + c.y, -c.y);
    if(c.x + c.y > 1.) c = vec2(1. - c.y, 1. - c.x);
  }
  return vec2(.5*(c.y - c.x), -H*(c.x + c.y));
}

vec3 layerColor(float layer, vec4 win, float side, vec2 q){
  vec2 e = foldTri(q/side + uShift) - vec2(0., -.57735);   // centred on the triangle's centroid
  float c = cos(win.z), s = sin(win.z);
  e = mat2(c, s, -s, c) * e;
  vec2 uv = win.xy + e*win.w;
  float uvPerPx = win.w / (side*uRes.y);
  float lod = max(log2(uvPerPx*uTexSize), 0.);
  return textureLod(uTex, vec3(uv, layer), lod).rgb;
}

void main(){
  if(uRaw >= 0.){ o = vec4(textureLod(uTex, vec3(vUv, uRaw), 0.).rgb, 1.); return; }
  vec2 q = (gl_FragCoord.xy - .5*uRes) / uRes.y;
  vec3 col = layerColor(uLayer.x, uWinA, uSide.x, q);
  if(uLayer.z > 0.001){
    vec3 b = layerColor(uLayer.y, uWinB, uSide.y, q);
    col = mix(col, b, uLayer.z);
  }
  o = vec4(col, 1.);
}`;

const LAYERS = 6;
const HOLD = 3.2;
const FADE = 1.0;
const CYCLE = HOLD * LAYERS;
const SCENE = [
  { side: 0.26, win: 0.2, vx: 0.02, vy: 0.012, spin: 0.13 },
  { side: 0.36, win: 0.24, vx: -0.014, vy: 0.02, spin: -0.1 },
  { side: 0.34, win: 0.24, vx: 0.018, vy: -0.012, spin: 0.12 },
  { side: 0.3, win: 0.2, vx: -0.02, vy: -0.01, spin: -0.14 },
  { side: 0.33, win: 0.2, vx: 0.016, vy: 0.018, spin: 0.11 },
  { side: 0.3, win: 0.17, vx: -0.022, vy: 0.014, spin: -0.12 },
];

const frac = (x: number) => x - Math.floor(x);
function windowFor(layer: number, t: number): [number, number, number, number] {
  const s = SCENE[layer];
  const ph = layer * 1.7;
  const cx = frac(0.13 * layer + t * s.vx + 0.045 * Math.sin(0.31 * t + ph));
  const cy = frac(0.29 * layer + t * s.vy + 0.045 * Math.cos(0.23 * t + ph));
  const rot = t * s.spin + 0.35 * Math.sin(0.17 * t + ph) + layer;
  const scale = s.win * (1 + 0.07 * Math.sin(0.45 * t + ph * 1.3));
  return [cx, cy, rot, scale];
}

export function LoginVideoPanel({ banner = false }: { banner?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const reduced = useAuthReducedMotion();
  const { playing, setPlaying, playRef, wakeRef } = usePlayState(reduced);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const cv = cvRef.current;
    if (!host || !cv) return undefined;

    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) {
      setFallback(true);
      return undefined;
    }

    // Compile and link without asking for the result yet: asking right away freezes the page until the GPU driver is done.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const program = (vs: string, fs: string) => {
      const p = gl.createProgram()!;
      const sources: [number, string][] = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]];
      for (const [type, src] of sources) {
        const sh = gl.createShader(type)!;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        gl.attachShader(p, sh);
      }
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      return p;
    };

    const genProg = program(VS.trimStart(), GEN_FS.trimStart());
    const mainProg = program(VS.trimStart(), MAIN_FS.trimStart());

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const size = Math.min(banner ? 512 : 1024, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    const levels = Math.floor(Math.log2(size)) + 1;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, size, size, LAYERS);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const fbo = gl.createFramebuffer();

    let uRes: WebGLUniformLocation | null = null;
    let uTex: WebGLUniformLocation | null = null;
    let uLayer: WebGLUniformLocation | null = null;
    let uWinA: WebGLUniformLocation | null = null;
    let uWinB: WebGLUniformLocation | null = null;
    let uSide: WebGLUniformLocation | null = null;
    let uTexSize: WebGLUniformLocation | null = null;
    let uShift: WebGLUniformLocation | null = null;
    let uRaw: WebGLUniformLocation | null = null;
    let uScene: WebGLUniformLocation | null = null;
    let linked = false;

    /** true once both programs are usable; false while still compiling or if they failed. */
    const checkLinked = () => {
      if (linked) return true;
      if (
        parallel &&
        !(gl.getProgramParameter(genProg, parallel.COMPLETION_STATUS_KHR) && gl.getProgramParameter(mainProg, parallel.COMPLETION_STATUS_KHR))
      ) {
        return false;
      }
      if (!gl.getProgramParameter(genProg, gl.LINK_STATUS) || !gl.getProgramParameter(mainProg, gl.LINK_STATUS)) {
        dead = true;
        setFallback(true);
        return false;
      }
      const U = (n: string) => gl.getUniformLocation(mainProg, n);
      uRes = U('uRes');
      uTex = U('uTex');
      uLayer = U('uLayer');
      uWinA = U('uWinA');
      uWinB = U('uWinB');
      uSide = U('uSide');
      uTexSize = U('uTexSize');
      uShift = U('uShift');
      uRaw = U('uRaw');
      uScene = gl.getUniformLocation(genProg, 'uScene');
      linked = true;
      return true;
    };

    let generated = 0;
    let ready = false;
    let dead = false;
    let vis = true;
    let raf = 0;
    let t = 0; // animation clock (seconds), advances only while playing
    let last = 0;

    // Each texture is painted in small tiles, one tile per frame, so clicks and typing stay responsive.
    const TILE = 256;
    const perSide = Math.ceil(size / TILE);
    let tile = 0;

    const generateNext = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, generated);
      gl.viewport(0, 0, size, size);
      gl.useProgram(genProg);
      gl.uniform1i(uScene, generated);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor((tile % perSide) * TILE, Math.floor(tile / perSide) * TILE, TILE, TILE);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.SCISSOR_TEST);
      gl.flush();
      tile += 1;
      if (tile < perSide * perSide) return;
      tile = 0;
      generated += 1;
      if (generated === LAYERS) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        const ext = gl.getExtension('EXT_texture_filter_anisotropic');
        if (ext) gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        ready = true;
        cv.style.opacity = '1';
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(cv.clientWidth * dpr));
      const h = Math.max(1, Math.round(cv.clientHeight * dpr));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
    };

    const draw = () => {
      resize();
      const tc = ((t % CYCLE) + CYCLE) % CYCLE;
      const idx = Math.floor(tc / HOLD);
      const local = tc - idx * HOLD;
      const next = (idx + 1) % LAYERS;
      const fadeStart = HOLD - FADE;
      let mixv = local > fadeStart ? (local - fadeStart) / FADE : 0;
      mixv = mixv * mixv * (3 - 2 * mixv);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.useProgram(mainProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.uniform1i(uTex, 0);
      gl.uniform2f(uRes, cv.width, cv.height);
      gl.uniform3f(uLayer, idx, next, mixv);
      gl.uniform4fv(uWinA, windowFor(idx, t));
      gl.uniform4fv(uWinB, windowFor(next, t));
      gl.uniform2f(uSide, SCENE[idx].side, SCENE[next].side);
      gl.uniform1f(uTexSize, size);
      gl.uniform2f(uShift, 0, 0);
      gl.uniform1f(uRaw, -1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const tick = (now: number) => {
      raf = 0;
      if (dead) return;
      if (!ready) {
        if (!checkLinked()) {
          if (!dead) raf = requestAnimationFrame(tick);
          return;
        }
        generateNext();
        raf = requestAnimationFrame(tick);
        if (ready) draw();
        return;
      }
      if (playRef.current && vis && !document.hidden) {
        t += Math.min(0.1, (now - last) / 1000);
        last = now;
        draw();
        raf = requestAnimationFrame(tick);
      }
    };
    const wake = () => {
      if (dead || raf) return;
      if (!ready || (playRef.current && vis && !document.hidden)) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else if (ready) {
        draw(); // paused / reduced motion: keep one still frame
      }
    };
    wakeRef.current = wake;
    wake();

    const io = new IntersectionObserver(([e]) => {
      vis = e.isIntersecting;
      wake();
    });
    io.observe(host);
    const ro = new ResizeObserver(() => {
      if (ready) draw();
    });
    ro.observe(host);
    document.addEventListener('visibilitychange', wake);
    const onLost = (e: Event) => {
      e.preventDefault();
      dead = true;
      cancelAnimationFrame(raf);
      raf = 0;
      setFallback(true);
    };
    cv.addEventListener('webglcontextlost', onLost);

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', wake);
      cv.removeEventListener('webglcontextlost', onLost);
      wakeRef.current = () => undefined;
      gl.deleteTexture(tex);
      gl.deleteFramebuffer(fbo);
      gl.deleteBuffer(vbo);
      gl.deleteProgram(genProg);
      gl.deleteProgram(mainProg);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banner]);

  return (
    <div
      ref={hostRef}
      className={`vk-filmhost vk-lv${banner ? ' vk-lv-banner' : ''}`}
      data-testid="auth-kaleidoscope"
      data-fallback={fallback ? '' : undefined}
    >
      <canvas
        ref={cvRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: fallback ? 'none' : 'block',
          opacity: 0,
          transition: 'opacity 1.2s ease',
          pointerEvents: 'none',
        }}
      />
      {!fallback && (
        <PlayButton
          playing={playing}
          onToggle={() => setPlaying((p) => !p)}
          className={banner ? 'vk-lv-pp' : 'vk-amb-pp'}
        />
      )}
    </div>
  );
}
