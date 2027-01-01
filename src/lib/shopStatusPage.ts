// src/lib/shopStatusPage.ts
// The designed 404 of shop.vireek.com (closed store, or unknown path once open).
// One inline nonce script (the mark animation); no forms, storage or third-party requests.

import { NET, NET_LINKS, SEQUENCE, SHAPES, VIEW_H, VIEW_W, pathFor, type Pt } from '../components/brand/vireekMarkGeometry.ts';

export const SHOP_PAGE_FONT = '/fonts/source-serif-4-latin-wght-normal.woff2';

const SITE = 'https://vireek.com';
// The hand-drawn mark of the main 404 page (components/brand/VireekMarkSketch), without React.
// Geometry is imported, so both marks always share the same shapes.
const HOME = SHAPES.thread;
const END = HOME[9];
const sketchOf = (p: readonly Pt[]) =>
  pathFor(p.map((q, i): Pt => {
    const j = i === 7 ? 6 : i;
    return [q[0] + 1.8 * Math.sin(j * 1.7 + 1), q[1] - 1.8 * Math.cos(j * 1.3)];
  }));

function markSvg(): string {
  const line = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const links = NET_LINKS.map(([a, c]) => line(NET[a][0], NET[a][1], NET[c][0], NET[c][1])).join('');
  const spokes = NET.map((q) => line(0, 0, q[0], q[1])).join('');
  const dots = NET.map((q) => `<circle class="dot" cx="${q[0]}" cy="${q[1]}" r="${q[2]}"/>`).join('');
  const path = (id: string, d: string, width: number) => `<path id="${id}" class="${id}" d="${d}" stroke-width="${width}" pathLength="1"/>`;
  return `<svg id="mark" class="mark" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="Vireek">
<defs><filter id="boil" filterUnits="userSpaceOnUse" x="-40" y="-40" width="${VIEW_W + 80}" height="${VIEW_H + 80}"><feTurbulence id="turb" type="fractalNoise" baseFrequency=".022" numOctaves="2" seed="1"/><feDisplacementMap in="SourceGraphic" scale="5.6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
<g filter="url(#boil)">${path('echo', pathFor(HOME), 6.5)}${path('sketch', sketchOf(HOME), 3)}${path('main', pathFor(HOME), 6.5)}
<circle id="ring" class="ring" cx="${END[0]}" cy="${END[1]}" r="21" opacity=".3"/>
<g id="net" class="net" transform="translate(${END[0]} ${END[1]})">${links}${spokes}${dots}</g>
<circle id="node" class="dot" cx="${END[0]}" cy="${END[1]}" r="14"/></g>
</svg>`;
}

// Timings, spring and click behaviour match VireekMarkSketch.
const MARK_SCRIPT = `(function(){
if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var S=${JSON.stringify(SHAPES)},SEQ=${JSON.stringify(SEQUENCE)};
function $(i){return document.getElementById(i)}
var svg=$('mark'),main=$('main'),echo=$('echo'),sk=$('sketch'),net=$('net'),ring=$('ring'),node=$('node'),turb=$('turb');
function copy(p){return p.map(function(q){return[q[0],q[1]]})}
function r(n){return Math.round(n*10)/10}
function path(p){var d='M'+r(p[0][0])+' '+r(p[0][1]);function g(i){return p[Math.max(0,Math.min(p.length-1,i))]}
for(var i=0;i<p.length-1;i++){var a=g(i-1),b=g(i),c=g(i+1),e=g(i+2),s=b[0]===c[0]&&b[1]===c[1];
d+='C'+(s?[b[0],b[1],c[0],c[1]]:[b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6,c[0]-(e[0]-b[0])/6,c[1]-(e[1]-b[1])/6]).concat(c).map(r).join(' ')}return d}
function sketch(p){return path(p.map(function(q,i){var j=i===7?6:i;return[q[0]+1.8*Math.sin(j*1.7+1),q[1]-1.8*Math.cos(j*1.3)]}))}
var cur=copy(S.thread),lag=copy(S.thread),from,to,k=0,moving=false,t0=0,hold=5.4,b=0,v=0,clock=0,last=0,done=false,seed=1,boil=0;
var lines=[main,echo,sk];lines.forEach(function(l){l.style.strokeDasharray='1';l.style.strokeDashoffset='1'});
function ease(u){return u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2}
function start(){k=(k+1)%SEQ.length;from=copy(cur);to=S[SEQ[k]];t0=clock;moving=true}
function frame(now){if(!seen){last=0;requestAnimationFrame(frame);return}var dt=last?Math.min(Math.max((now-last)/1000,0),.05):0;last=now;clock+=dt;
boil+=dt;if(boil>=.07){boil=0;seed=seed%50+1;turb.setAttribute('seed',seed)}
var iu=Math.min(clock/2.2,1);
if(!done){main.style.strokeDashoffset=Math.pow(1-iu,3);var o=Math.pow(1-Math.max(0,Math.min(1,(clock-.1)/2.2)),3);echo.style.strokeDashoffset=sk.style.strokeDashoffset=o;
if(iu>=1){done=true;lines.forEach(function(l){l.style.strokeDasharray='none';l.style.strokeDashoffset='0'})}}
if(done&&!moving&&clock>=hold)start();
if(moving){var u=Math.min((clock-t0)/1.3,1),m=ease(u);cur.forEach(function(q,i){q[0]=from[i][0]+(to[i][0]-from[i][0])*m;q[1]=from[i][1]+(to[i][1]-from[i][1])*m});
if(u>=1){moving=false;hold=clock+(k===0?3.2:1.1)}}
var home=done&&!moving&&k===0;v+=(((home?1:0)-b)*230-v*16)*dt;b=Math.max(0,b+v*dt);
var f=1-Math.exp(-dt/.14);lag.forEach(function(q,i){q[0]+=(cur[i][0]-q[0])*f;q[1]+=(cur[i][1]-q[1])*f});
main.setAttribute('d',path(cur));echo.setAttribute('d',path(lag));sk.setAttribute('d',sketch(lag));
var p=cur[9],show=done?1:Math.max(0,(iu-.85)/.15),R=(11+3*Math.min(b,1.3))*show;
[node,ring].forEach(function(c){c.setAttribute('cx',p[0]);c.setAttribute('cy',p[1])});node.setAttribute('r',R);ring.setAttribute('r',R+7);ring.setAttribute('opacity',.3*show);
if(b<.01)net.setAttribute('display','none');else{net.removeAttribute('display');net.setAttribute('transform','translate('+p[0]+' '+p[1]+') rotate('+(home?3*Math.sin(clock*1.6):0)+') scale('+b+')');net.style.opacity=Math.min(b,1)}
requestAnimationFrame(frame)}
function play(){if(done&&!moving&&k===0)start()}
svg.addEventListener('pointerdown',play);
svg.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();play()}});
svg.setAttribute('role','button');svg.setAttribute('tabindex','0');svg.setAttribute('aria-label','Vireek — play animation');
var seen=true;if('IntersectionObserver' in window)new IntersectionObserver(function(x){seen=x[0].isIntersecting}).observe(svg);
requestAnimationFrame(frame)})();`;

const COPY = {
  closed: {
    title: 'The Vireek store isn’t open yet',
    body: 'There is nothing to buy here today. You’ll find the product, pricing and help on vireek.com.',
  },
  missing: {
    title: 'We can’t find that page',
    body: 'The address may be mistyped, or the page has moved.',
  },
} as const;

export type ShopStatusKind = keyof typeof COPY;

const LINKS = [
  ['Pricing', 'Plans for home service businesses', '/pricing'],
  ['Help center', 'Setup guides and answers', '/help'],
  ['Contact', 'Talk to the Vireek team', '/contact'],
] as const;

export function renderShopStatusPage(kind: ShopStatusKind, nonce: string): string {
  const { title, body } = COPY[kind];
  const rows = LINKS.map(
    ([name, note, path]) => `<li><a href="${SITE}${path}"><b>${name}</b><span>${note}</span><i aria-hidden="true">›</i></a></li>`,
  ).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} | Vireek</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style nonce="${nonce}">
@font-face{font-family:'Source Serif 4';font-weight:200 900;font-display:swap;src:url('${SHOP_PAGE_FONT}') format('woff2')}
:root{color-scheme:light dark;--bg:#faf9f5;--ink:#000;--soft:#3d3d3a;--line:#e6e4da;--well:#f2f0e9;--mark:#0d5a73}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--ink:#fff;--soft:#d1cfc5;--line:#3d3d3a;--well:#1f1e1d;--mark:#4ba3bd}}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font:1.0625rem/1.55 'Source Serif 4',Georgia,serif;-webkit-font-smoothing:antialiased}
main{max-width:45rem;margin:0 auto;padding:clamp(3rem,9vh,6rem) 1.5rem 4rem;text-align:center}
.mark{display:block;width:clamp(150px,50vw,230px);height:auto;margin:0 auto;overflow:visible;cursor:pointer;touch-action:manipulation}
.echo,.sketch,.main,.net line,.ring{fill:none;stroke-linecap:round;stroke-linejoin:round}
.main{stroke:var(--ink)}
.echo{stroke:#8a5242;opacity:.7}
.sketch,.ring{stroke:var(--mark)}
.ring{stroke-width:2}
.net line{stroke:var(--mark);stroke-width:2.2}
.dot{fill:var(--mark)}
main{animation:rise .5s cubic-bezier(.16,1,.3,1) both}
@keyframes rise{from{opacity:0;transform:translateY(18px)}}
@media (prefers-reduced-motion:reduce){main{animation:none}.echo{display:none}}
h1{margin-top:2.5rem;font-size:clamp(2.75rem,1.5rem + 5vw,5rem);font-weight:400;line-height:1.04;letter-spacing:-.03em;text-wrap:balance}
.lead{max-width:32rem;margin:1.5rem auto 0;font-size:1.1875rem;color:var(--soft);text-wrap:pretty}
.cta{display:inline-block;margin-top:2.25rem;padding:.875rem 1.75rem;border-radius:.625rem;background:var(--ink);color:var(--bg);font-weight:600;text-decoration:none}
.cta:hover{opacity:.85}
ul{list-style:none;margin-top:clamp(4rem,10vh,6rem);border-top:1px solid var(--line);text-align:left}
li{border-bottom:1px solid var(--line)}
li a{display:grid;grid-template-columns:10rem 1fr auto;gap:1rem;align-items:center;min-height:4.5rem;padding:.75rem 1rem;color:inherit;text-decoration:none}
li a:hover{background:var(--well)}
li b{font-size:1.1875rem;font-weight:600}
li span{color:var(--soft)}
li i{font-style:normal;font-size:1.5rem}
a:focus-visible,.mark:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
@media (max-width:34rem){li a{grid-template-columns:1fr auto;gap:0 1rem}li span{grid-row:2}li i{grid-column:2;grid-row:1/span 2}}
</style>
</head>
<body>
<main>
${markSvg()}
<h1>${title}</h1>
<p class="lead">${body}</p>
<a class="cta" href="${SITE}/">Go to vireek.com</a>
<ul>
${rows}
</ul>
</main>
<script nonce="${nonce}">${MARK_SCRIPT}</script>
</body>
</html>
`;
}
