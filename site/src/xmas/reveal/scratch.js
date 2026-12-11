// 3. Lottery scratch card. Mask r = scratched.
import { HEAD, NOISE, UNIFORMS } from './glsl.js';

// Nothing in the foil moves by itself; the pass still runs so the mask
// keeps its ping-pong home like the other effects.
const sim = `${HEAD}${UNIFORMS}
void main(){ outColor=texture(uMask,vUv); }`;

const stamp = `
float stampValue(float d,float r,float along,float across,float seed){
  float rr=r*(.8+.32*vnoise(vec2(along*.22,seed*3.)));
  float core=smoothstep(rr,rr*.86,d);
  // A coin leaves slivers of foil behind; a second pass takes them off.
  float sliver=smoothstep(.3,.5,vnoise(vec2(across*1.25,along*.05+seed*9.)));
  return core*mix(.42,1.,sliver);
}`;

const display = `${HEAD}${NOISE}${UNIFORMS}
float letter(vec2 uv){ return texture(uAux,uv).g; }
float foilAt(vec2 uv,vec2 p){
  float f=1.-smoothstep(.46,.54,texture(uMask,uv).r);
  // Flourish: what is left crumbles off in chips.
  float chip=vnoise(p/11.)*.55+hash12(floor(p/5.))*.45;
  return f*(1.-smoothstep(chip-.04,chip+.04,uFinish*1.3));
}
void main(){
  vec2 p=vUv*uSize;
  float foil=foilAt(vUv,p);

  // Brushed metal with a slow sheen that also follows the finger.
  float brush=vnoise(vec2(p.x*.07,p.y*2.4))*.6+vnoise(vec2(p.x*.4,p.y*6.))*.4;
  float phase=(p.x*.9+p.y)*.011+uTime*.55+brush*1.3+uPointer.x*.006;
  float sheen=pow(.5+.5*sin(phase),5.);
  vec3 col=mix(vec3(.50,.52,.56),vec3(.80,.82,.85),brush);
  col+=sheen*vec3(.30,.29,.24);
  col+=.05*cos(vec3(0.,2.1,4.2)+phase*1.6);          // a breath of holographic colour

  // Printed pattern: rows of little six-point flakes in gold.
  vec2 cell=p/46.; cell.x+=.5*mod(floor(cell.y),2.);
  vec2 q=fract(cell)-.5;
  float ang=atan(q.y,q.x), rr=length(q);
  float flake=smoothstep(.03,.0,abs(sin(ang*3.))*rr-.012)*smoothstep(.3,.26,rr);
  col=mix(col,vec3(.86,.70,.36)*(.8+.5*sheen),flake*.55);

  // Team letter pressed into the foil.
  float e=2.2;
  float L=letter(vUv);
  vec2 lg=vec2(letter(vUv+vec2(e,0.)/uSize)-letter(vUv-vec2(e,0.)/uSize),
               letter(vUv+vec2(0.,e)/uSize)-letter(vUv-vec2(0.,e)/uSize));
  col=mix(col,col*vec3(1.08,.96,.72)+.04,L*.8);
  col+=dot(lg,vec2(-.7,.7))*.9;
  col*=.93+.14*hash12(p*1.7);                         // grain

  // Torn edge: darker lip, and a thin shadow on the card just outside it.
  float lip=foil*(1.-foilAt(vUv+vec2(1.6,-1.6)/uSize,p+vec2(1.6,-1.6)));
  col*=1.-.45*lip;
  float shadow=(1.-foil)*foilAt(vUv+vec2(-2.2,2.2)/uSize,p+vec2(-2.2,2.2))*.28;
  float a=max(foil,shadow);
  outColor=vec4(col*foil,a);
}`;

const rnd = (a, b) => a + Math.random() * (b - a);
const silver = () => { const v = rnd(0.55, 0.95); return [v, v, v * 1.03]; };

function flake(ctx, x, y, vx, vy, delay = 0) {
  const s = rnd(2.5, 7);
  ctx.sprite({
    kind: 0, x, y, w: s, h: s * rnd(0.6, 1.2), rot: rnd(0, 6.3), vr: rnd(-14, 14),
    vx, vy, g: 1100, drag: 1.2, color: silver(), life: rnd(1, 1.9), fade: 0.25, delay,
  });
}

export default {
  name: 'scratch',
  instruction: 'Scratch off the foil',
  maskMax: 512,
  finishSeconds: 1.3,
  coverage: { channel: 0, threshold: 128 },
  sim, display,
  stamp: { glsl: stamp, blend: 'max', channels: [true, false, false, false] },
  radius: 21,

  onDown(ctx, p) { ctx.stamp(p.x, p.y, p.x + 0.5, p.y, this.radius * 0.8, 1); },
  onMove(ctx, a, b, dist) {
    ctx.stamp(a.x, a.y, b.x, b.y, this.radius, 1);
    // Flakes only come off where there is still foil to take.
    const v = ctx.sample(b.x, b.y);
    if (v >= 0 && v > 200) return;
    const n = Math.min(7, Math.floor(dist / 5 + Math.random()));
    const dx = (b.x - a.x) / (dist || 1), dy = (b.y - a.y) / (dist || 1);
    for (let i = 0; i < n; i++) {
      const sp = rnd(30, 170);
      flake(ctx, b.x + rnd(-14, 14), b.y + rnd(-14, 14), dx * sp + rnd(-70, 70), dy * sp + rnd(-150, 10));
    }
  },
  audioLevel: (ctx) => (ctx.down ? Math.min(1, ctx.speed / 650) : 0),
  onFinish(ctx) {
    const n = ctx.cells;
    for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
      const x = ((gx + 0.5) / n) * ctx.W, y = ((gy + 0.5) / n) * ctx.H;
      if (ctx.sample(x, y) > 128 || Math.random() > 0.5) continue;
      flake(ctx, x + rnd(-8, 8), y + rnd(-8, 8), rnd(-60, 60), rnd(-90, 30), rnd(0, 0.85));
    }
  },
};
