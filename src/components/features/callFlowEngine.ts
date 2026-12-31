/** WebGL renderer for CallFlow: scattered calls converge on one answer and leave as ordered lanes. */

/** 100 × 2π seconds. Every time-based term in the shader completes whole cycles in this span. */
const LOOP_SECONDS = 628.3185307;
const MAX_PIXEL_RATIO = 1.5;

const VERTEX = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }';

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 r; uniform float t, lift;
float hash(float n){ return fract(sin(n*12.9898)*4375.8545); }
void main(){
  float px=1.1*max(1.,r.y/600.);
  float u=gl_FragCoord.x/r.x-.5, v=(gl_FragCoord.y-.5*r.y)/r.y - lift*.02;
  float chaos=smoothstep(0.,.5,-u), order=smoothstep(.02,.24,u);
  vec3 col=mix(vec3(.022,.024,.075),vec3(.008,.009,.03),abs(v)*1.6);
  for(int i=0;i<56;i++){
    float n=float(i), lane=floor(n/8.), h=hash(n+3.);
    float wild=(h-.5)*.7 + .1*sin(u*9.+t*.7+h*40.) + .045*sin(u*19.-t*.5+h*90.);
    float tidy=(lane-3.)*.095 + (mod(n,8.)-3.5)*.0042;
    float d=abs(v - wild*chaos - tidy*order)*r.y;
    float pulse=exp(-60.*pow(fract(u*.8-t*.15915494-h)-.5,2.));
    vec3 c=mix(vec3(.55,.5,.85),mix(vec3(.31,.275,.9),vec3(.3,.55,1.),lane/6.),smoothstep(-.12,.14,u));
    col+=c*(exp(-d*d/(px*px))*(.28+.9*pulse)+.012/(d+4.));
  }
  float knot=length(vec2(u*r.x/r.y,v));
  col+=vec3(.55,.6,1.)*exp(-knot*22.)*(.7+.15*sin(t*2.)) + vec3(exp(-knot*90.));
  float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  gl_FragColor=vec4(col/(1.+col*.4)+(grain-.5)*.018,1.);
}`;

export interface CallFlowHandle {
  setPaused(paused: boolean): void;
  destroy(): void;
}

/** Returns null when WebGL is unavailable, so the caller can keep its static fallback. */
export function mountCallFlow(canvas: HTMLCanvasElement, startPaused: boolean): CallFlowHandle | null {
  const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  let timeLocation: WebGLUniformLocation | null = null;
  let sizeLocation: WebGLUniformLocation | null = null;
  let liftLocation: WebGLUniformLocation | null = null;

  const build = (): boolean => {
    const program = gl.createProgram();
    if (!program) return false;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type);
      if (!shader) return false;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    sizeLocation = gl.getUniformLocation(program, 'r');
    timeLocation = gl.getUniformLocation(program, 't');
    liftLocation = gl.getUniformLocation(program, 'lift');
    return true;
  };

  if (!build()) return null;

  let paused = startPaused;
  let visible = true;
  let frame = 0;
  let previous = 0;
  let time = 12;
  let lift = 0;
  let liftTarget = 0;

  const draw = () => {
    if (gl.isContextLost()) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(sizeLocation, canvas.width, canvas.height);
    gl.uniform1f(timeLocation, time);
    gl.uniform1f(liftLocation, lift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const tick = (now: number) => {
    const delta = Math.max(0, Math.min((now - previous) / 1000, 0.05));
    previous = now;
    time = (time + delta) % LOOP_SECONDS;
    lift += (liftTarget - lift) * Math.min(1, delta * 3);
    draw();
    frame = requestAnimationFrame(tick);
  };

  const sync = () => {
    cancelAnimationFrame(frame);
    if (!paused && visible) {
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    } else {
      draw();
    }
  };

  const resize = new ResizeObserver(() => {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    draw();
  });
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });

  const onPointer = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    liftTarget = 0.5 - (event.clientY - box.top) / (box.height || 1);
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    canvas.style.visibility = 'hidden';
  };
  const onRestored = () => {
    if (!build()) return;
    canvas.style.visibility = '';
    sync();
  };

  canvas.addEventListener('pointermove', onPointer);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  resize.observe(canvas);
  viewport.observe(canvas);
  sync();

  return {
    setPaused(next) {
      paused = next;
      sync();
    },
    destroy() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      viewport.disconnect();
      canvas.removeEventListener('pointermove', onPointer);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    },
  };
}
