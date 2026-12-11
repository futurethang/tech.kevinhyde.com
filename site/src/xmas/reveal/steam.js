// 1. Steamy window. Mask r = how clear the glass is (1 = wiped).
import { HEAD, NOISE, UNIFORMS } from './glsl.js';

const sim = `${HEAD}${NOISE}${UNIFORMS}
void main(){
  vec4 m=texture(uMask,vUv);
  float nb=(texture(uMask,vUv+vec2(uTexel.x,0.)).r+texture(uMask,vUv-vec2(uTexel.x,0.)).r
           +texture(uMask,vUv+vec2(0.,uTexel.y)).r+texture(uMask,vUv-vec2(0.,uTexel.y)).r)*.25;
  // Condensation creeps back: slowly everywhere, faster from the fogged edges in, and in patches.
  float patchy=.5+vnoise(vUv*uSize/46.+uTime*.03);
  float rate=(.012+.07*clamp(m.r-nb+.04,0.,1.)*4.+.025*(1.-nb))*patchy;
  // 8-bit target: take whole steps, and dither the remainder so slow rates still move.
  float lsb=rate*uDt*255.;
  float r=m.r-(floor(lsb)+step(hash12(gl_FragCoord.xy+uFrame*1.7),fract(lsb)))/255.;
  outColor=vec4(max(r,0.),0.,0.,1.);
}`;

const stamp = `
float stampValue(float d,float r,float along,float across,float seed){
  float edge=smoothstep(r,r*.5,d);
  // A fingertip is not a squeegee: it leaves streaks along the stroke.
  float streak=.66+.34*vnoise(vec2(across*.45,seed*7.));
  streak*=.88+.12*vnoise(vec2(across*2.1,along*.04));
  return edge*streak;
}`;

const display = `${HEAD}${NOISE}${UNIFORMS}
vec3 scene(vec2 uv){ return mix(uBg,uInk,texture(uAux,uv).r); }
void main(){
  vec2 p=vUv*uSize;
  float clear=texture(uMask,vUv).r;

  // Flourish: the fog lets go and runs off the glass from the top, in fingers.
  float fingers=vnoise(vec2(p.x/15.,3.))*.22+vnoise(vec2(p.x/70.,9.))*.2;
  float front=uFinish*1.55-fingers*(1.-uFinish*.4);
  clear=max(clear,smoothstep(0.,.07,front-(1.-vUv.y)));

  // The fog: soft clouds, a speckle of micro-condensation, and Christmas
  // lights glowing through from the other side.
  float cloud=fbm(p/130.+uTime*.012);
  vec3 fog=mix(vec3(.74,.75,.76),vec3(.93,.91,.87),cloud);
  fog*=.955+.07*vnoise(p*.85);
  for(int i=0;i<7;i++){
    vec2 h=hash22(vec2(float(i),7.3));
    vec2 c=vec2(h.x,.12+.8*h.y)*uSize;
    float tw=.75+.25*sin(uTime*(.6+h.x)+float(i));
    vec3 tint=i%3==0?vec3(1.,.42,.3):(i%3==1?vec3(1.,.78,.36):vec3(.4,.85,.5));
    fog=mix(fog,fog*.6+tint*.62,.55*tw*smoothstep(95.,0.,distance(p,c)));
  }
  float a=min(1.,pow(clamp(1.-clear,0.,1.),.8)*1.06);
  vec3 col=fog;

  // A darker wet line where fog meets wiped glass.
  float band=smoothstep(.25,.5,clear)*(1.-smoothstep(.5,.85,clear));
  col*=1.-.1*band;

  // Water drops are little lenses: the clue shows through them, bent.
  vec4 d=texture(uDrops,vUv);
  if(d.a>.01){
    vec2 n=d.rg*2.-1.;
    vec3 through=scene(vUv+n*d.b*vec2(11.)/uSize);
    through=mix(through,fog*1.04,.62*(1.-clear));
    float spec=pow(max(dot(normalize(vec3(n,.55)),normalize(vec3(-.45,.6,.66))),0.),22.);
    through*=1.-.4*smoothstep(.2,1.,length(n))*clamp(.5-n.y,0.,1.);
    through+=spec*.9+.3*smoothstep(.35,1.,length(n))*clamp(-n.y,0.,1.);
    col=mix(col,through,d.a);
    a=mix(a,.96,d.a);
  }
  outColor=vec4(col*a,a);
}`;

const rnd = (a, b) => a + Math.random() * (b - a);

function bead(ctx, x, y, runner) {
  if (ctx.drops.length > 640) {
    const i = ctx.drops.findIndex((d) => !d.run && d.rmax === Infinity);
    ctx.drops.splice(i < 0 ? 0 : i, 1);
  }
  ctx.drops.push({
    x, y, r: rnd(1.1, 2.6), grow: rnd(0.5, 1.6), run: false, v: 0, phase: rnd(0, 6), sinceTrail: 0, stretch: 0,
    rmax: runner ? rnd(4.2, 7.5) : Infinity, cap: rnd(2.2, 3.8), life: rnd(7, 15), age: 0,
  });
}

export default {
  name: 'steam',
  instruction: 'Wipe the window',
  maskMax: 512,
  drops: true,
  finishSeconds: 1.5,
  coverage: { channel: 0, threshold: 120 },
  sim, display,
  stamp: { glsl: stamp, blend: 'max', channels: [true, false, false, false] },
  radius: 30,

  init(ctx) {
    ctx.nextAmbient = 0.8;
    for (let i = 0; i < 26; i++) bead(ctx, rnd(0, ctx.W), rnd(0, ctx.H), Math.random() < 0.3);
  },
  onDown(ctx, p) { ctx.stamp(p.x, p.y, p.x, p.y, this.radius, 0.9); },
  onMove(ctx, a, b, dist) {
    ctx.stamp(a.x, a.y, b.x, b.y, this.radius, 1);
    // Water pushed aside beads up along the edges of the stroke.
    const n = Math.min(3, Math.floor(dist / 24 + Math.random() * 0.8));
    const nx = -(b.y - a.y) / (dist || 1), ny = (b.x - a.x) / (dist || 1);
    for (let i = 0; i < n; i++) {
      const t = Math.random(), side = Math.random() < 0.5 ? -1 : 1, off = this.radius * rnd(0.8, 1.08) * side;
      bead(ctx, a.x + (b.x - a.x) * t + nx * off, a.y + (b.y - a.y) * t + ny * off, Math.random() < 0.4);
    }
  },
  update(ctx, dt) {
    ctx.nextAmbient -= dt;
    if (ctx.nextAmbient < 0 && !ctx.finishing) {
      ctx.nextAmbient = rnd(0.7, 1.9);
      bead(ctx, rnd(0, ctx.W), rnd(0, ctx.H * 0.6), true);
      ctx.drops[ctx.drops.length - 1].r = rnd(3, 4.4);
    }
    for (let i = ctx.drops.length - 1; i >= 0; i--) {
      const d = ctx.drops[i];
      d.age += dt;
      if (!d.run) {
        if (d.trail) {                         // residue left behind a running drop
          d.r -= dt * d.shrink;
          if (d.r < 0.4) ctx.drops.splice(i, 1);
          continue;
        }
        d.r = Math.min(d.r + d.grow * dt, d.rmax === Infinity ? d.cap : 99);
        if (d.r >= d.rmax) d.run = true;       // heavy enough: let go
        else if (d.rmax === Infinity && d.age > d.life) { d.r -= dt * 1.2; d.cap = d.r; if (d.r < 0.5) ctx.drops.splice(i, 1); }
        continue;
      }
      // Running: stick-slip down the glass with a little wander.
      const target = (36 + d.r * 26) * (0.35 + 0.65 * Math.abs(Math.sin(d.age * 2.1 + d.phase)));
      d.v += (target - d.v) * Math.min(1, dt * 5);
      const px = d.x, py = d.y;
      d.y += d.v * dt;
      d.x += Math.sin(d.age * 3.3 + d.phase) * d.v * 0.1 * dt;
      d.stretch = Math.min(0.7, d.v / 260);
      d.sinceTrail += d.v * dt;
      ctx.stamp(px, py, d.x, d.y, d.r * 0.8, 0.55);
      if (d.sinceTrail > 6) {
        d.sinceTrail = 0;
        d.r -= 0.07;
        ctx.drops.push({ x: px + rnd(-0.8, 0.8), y: py, r: rnd(0.7, d.r * 0.5), trail: true, shrink: rnd(0.25, 0.7), run: false, age: 0, stretch: 0 });
      }
      if (d.y > ctx.H + 12 || d.r < 1.7) ctx.drops.splice(i, 1);
    }
  },
  onFinish(ctx) {
    for (let i = 0; i < 46; i++) {
      bead(ctx, rnd(0, ctx.W), rnd(-10, ctx.H * 0.5), true);
      const d = ctx.drops[ctx.drops.length - 1];
      d.r = rnd(4, 7.5); d.rmax = d.r; d.v = rnd(120, 320);
    }
  },
};
