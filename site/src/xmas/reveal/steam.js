// 1. Steamy window.
// Mask r = how clear the glass is now (1 = wiped), g = whether it has ever
// been wiped. Fresh steam is a continuous film; what creeps back onto wiped
// glass is thinner and comes back as separate beads, as it does on a real pane.
import { HEAD, NOISE, UNIFORMS, BEADS, SCENE } from './glsl.js';
import { bead, beadStroke, updateDrops } from './drops.js';

const sim = `${HEAD}${NOISE}${UNIFORMS}
void main(){
  vec4 m=texture(uMask,vUv);
  float nb=(texture(uMask,vUv+vec2(uTexel.x,0.)).r+texture(uMask,vUv-vec2(uTexel.x,0.)).r
           +texture(uMask,vUv+vec2(0.,uTexel.y)).r+texture(uMask,vUv-vec2(0.,uTexel.y)).r)*.25;
  float wiped=max(m.g,m.r);
  // Condensation creeps back: slowly everywhere, faster from the fogged edges in, and in patches.
  float patchy=.5+vnoise(vUv*uSize/46.+uTime*.03);
  float rate=(.014+.05*clamp((m.r-nb)*4.+.1,0.,1.)+.02*(1.-nb))*patchy;
  // 8-bit target: take whole steps, and dither the remainder so slow rates still move.
  float lsb=rate*uDt*255.;
  float r=m.r-(floor(lsb)+step(hash12(gl_FragCoord.xy+uFrame*1.7),fract(lsb)))/255.;
  // Wiped glass only mists over lightly: it never hides the clue again.
  r=max(r,min(m.r,.78*wiped));
  outColor=vec4(max(r,0.),wiped,0.,1.);
}`;

const stamp = `
float stampValue(float d,float r,float along,float across,float seed){
  float edge=smoothstep(r,r*.45,d);
  // A fingertip is not a squeegee: it leaves streaks along the stroke.
  float streak=.84+.16*vnoise(vec2(across*.5,seed*7.));
  streak*=.93+.07*vnoise(vec2(across*2.3,along*.04));
  return edge*streak;
}`;

const display = `${HEAD}${NOISE}${UNIFORMS}${BEADS}${SCENE}
float clearAt(vec2 uv){ return texture(uMask,uv).r; }
void main(){
  vec2 p=vUv*uSize;
  vec4 m=texture(uMask,vUv);

  // Only when the page is asked to skip the effect: the fog runs off from the top.
  float fingers=vnoise(vec2(p.x/15.,3.))*.22+vnoise(vec2(p.x/70.,9.))*.2;
  float gone=smoothstep(0.,.07,uFinish*1.55-fingers*(1.-uFinish*.4)-(1.-vUv.y));
  float clear=max(m.r,gone), wiped=max(m.g,gone);
  float fogAmt=1.-clear;

  // The fog: lit grey by the room, with the lights outside blooming through it.
  float cloud=fbm(p/150.+uTime*.01);
  vec3 fog=mix(vec3(.52,.55,.59),vec3(.76,.77,.78),cloud);
  fog+=glow(vUv)*.4;
  fog*=.92+.13*(vnoise(p*1.4)*.6+vnoise(p*3.3)*.4);   // micro-condensation

  // Mist returning to wiped glass: separate beads, larger the longer it has had.
  vec4 b=beads(p/3.1);
  float size=.52*smoothstep(.09,.24,fogAmt)*step(.3,b.w);
  float beadA=smoothstep(size,size-.15,b.z);
  float lit=clamp(dot(-b.xy,vec2(-.6,.7))*2.5+.4,0.,1.);
  float fresh=min(1.,pow(fogAmt,.75)*1.08);
  float misted=fogAmt*(.2+1.5*beadA);
  float wet=smoothstep(.25,.55,wiped);
  float a=mix(fresh,misted,wet);
  vec3 col=fog*mix(1.,.82+.4*lit,wet*beadA);

  // Water pushed to the edge of a stroke stands in a ridge and bends what is behind it.
  vec2 e=uTexel*1.6;
  vec2 cg=vec2(clearAt(vUv+vec2(e.x,0.))-clearAt(vUv-vec2(e.x,0.)),clearAt(vUv+vec2(0.,e.y))-clearAt(vUv-vec2(0.,e.y)));
  float ridge=smoothstep(.18,.5,clear)*(1.-smoothstep(.5,.86,clear))*smoothstep(.03,.2,length(cg))*(1.-gone);
  vec3 bent=scene(vUv-cg*vec2(16.)/uSize);
  bent=mix(bent,fog,.35);
  bent+=.8*pow(clamp(dot(normalize(vec3(cg*7.,.5)),normalize(vec3(-.45,.55,.7))),0.,1.),18.);
  col=mix(col,bent,ridge*.8);
  a=max(a,ridge*.85);

  drops(col,a,fogAmt);
  outColor=vec4(col*a,a);
}`;

const rnd = (a, b) => a + Math.random() * (b - a);

export default {
  name: 'steam',
  instruction: 'Rub the glass with your finger. Keep rubbing to clear it all.',
  maskMax: 512,
  drops: true,
  lights: true,
  finishSeconds: 1.5,
  coverage: { channel: 1, threshold: 120 },
  sim, display,
  stamp: { glsl: stamp, blend: 'max', channels: [true, false, false, false] },
  radius: 27,

  init(ctx) {
    ctx.nextAmbient = 0.8;
    for (let i = 0; i < 30; i++) bead(ctx, rnd(0, ctx.W), rnd(0, ctx.H), Math.random() < 0.3);
  },
  onDown(ctx, p) { ctx.stamp(p.x, p.y, p.x, p.y, this.radius, 0.9); },
  onMove(ctx, a, b, dist) {
    ctx.stamp(a.x, a.y, b.x, b.y, this.radius, 1);
    beadStroke(ctx, a, b, dist, this.radius);
  },
  update(ctx, dt) {
    ctx.nextAmbient -= dt;
    if (ctx.nextAmbient < 0 && !ctx.finishing) {
      ctx.nextAmbient = rnd(2.5, 6);
      bead(ctx, rnd(0, ctx.W), rnd(0, ctx.H * 0.6), true).r = rnd(3, 4.4);
    }
    updateDrops(ctx, dt, 0.5);
  },
  onFinish(ctx) {
    for (let i = 0; i < 46; i++) {
      const d = bead(ctx, rnd(0, ctx.W), rnd(-10, ctx.H * 0.5), true);
      d.r = rnd(4, 7.5); d.rmax = d.r; d.v = rnd(120, 320);
    }
  },
};
