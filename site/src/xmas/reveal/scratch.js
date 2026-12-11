// 3. Lottery scratch card. Mask r = scratched.
import { HEAD, NOISE, UNIFORMS, BEADS } from './glsl.js';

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

const display = `${HEAD}${NOISE}${UNIFORMS}${BEADS}
float letter(vec2 uv){ return texture(uAux,uv).g; }
float foilAt(vec2 uv,vec2 p){
  // The coating does not tear cleanly: it breaks along its own grain.
  float thr=.5+(vnoise(p*1.3)-.5)*.24+(hash12(floor(p*1.1))-.5)*.08;
  float f=1.-smoothstep(thr-.03,thr+.03,texture(uMask,uv).r);
  // Only when the page is asked to skip the effect: what is left crumbles off.
  float chip=vnoise(p/11.)*.55+hash12(floor(p/5.))*.45;
  return f*(1.-smoothstep(chip-.04,chip+.04,uFinish*1.3));
}
void main(){
  vec2 p=vUv*uSize;
  float s=texture(uMask,vUv).r;
  float foil=foilAt(vUv,p);

  // The coating: matte silver latex, mottled, with metal pigment in it.
  vec3 base=vec3(.58,.59,.61)*(.88+.24*fbm(p/38.))*(.95+.1*hash12(floor(p*uScale)));
  // Security print: two families of wavy guilloche lines, a shade darker.
  float w1=abs(sin(p.y*.33+5.*sin(p.x*.021)+2.*sin(p.x*.007)));
  float w2=abs(sin(p.y*.33-5.*sin(p.x*.021+1.3)+1.));
  base*=1.-.2*smoothstep(.2,.05,min(w1,w2));

  // Surface: the team letter pressed into it, plus the tooth of the coating.
  float e=1.6, L=letter(vUv);
  vec2 lg=vec2(letter(vUv+vec2(e,0.)/uSize)-letter(vUv-vec2(e,0.)/uSize),
               letter(vUv+vec2(0.,e)/uSize)-letter(vUv-vec2(0.,e)/uSize));
  vec2 tooth=vec2(vnoise(p*.9)-.5,vnoise(p*.9+40.)-.5)*.2;
  vec3 n=normalize(vec3(lg*3.4+tooth,1.));
  // One broad light that drifts slowly and leans toward the finger.
  vec2 lp=uSize*vec2(.5+.35*sin(uTime*.35),.62+.2*cos(uTime*.27))+(uPointer-uSize*.5)*.25;
  vec3 Ld=normalize(vec3(lp-p,260.)), Hv=normalize(Ld+vec3(0.,0.,1.));
  float nh=clamp(dot(n,Hv),0.,1.), soft=pow(nh,6.);
  vec3 col=base*(.56+.46*clamp(dot(n,Ld),0.,1.))+vec3(.9,.92,.95)*(pow(nh,40.)*.28+soft*.1);
  // Metal flakes: each has its own tilt and flashes only when the light finds it.
  vec2 cell=floor(p*1.4);
  vec3 fn=normalize(vec3(hash22(cell)-.5,.55));
  col+=step(.8,hash12(cell+9.))*pow(clamp(dot(fn,Hv),0.,1.),90.)*1.3;
  // Hairline scuffs from being handled, at two angles.
  float scuff=smoothstep(.72,.8,vnoise(vec2(dot(p,vec2(.9,.44))*.03,dot(p,vec2(-.44,.9))*1.6)))
             +smoothstep(.75,.82,vnoise(vec2(dot(p,vec2(.3,.95))*.03+9.,dot(p,vec2(-.95,.3))*1.9)));
  col+=scuff*.06*(.4+soft*2.);
  col=mix(col,col*1.07+.02,L*.6);          // inside the letter is pressed smooth
  col*=1.-.3*min(1.,length(lg)*1.3);       // shadow in the step of the deboss

  // Torn edge: a bright lip toward the light, a dark one away from it,
  // and a thin shadow on the card just outside.
  float toLight=foil*(1.-foilAt(vUv+vec2(-1.4,1.4)/uSize,p+vec2(-1.4,1.4)));
  float fromLight=foil*(1.-foilAt(vUv+vec2(1.4,-1.4)/uSize,p+vec2(1.4,-1.4)));
  col=mix(col,vec3(.95,.96,.98),toLight*.5);
  col*=1.-.45*fromLight;
  float a=foil;
  vec3 outc=col*foil;
  float shadow=(1.-a)*foilAt(vUv+vec2(-2.4,2.4)/uSize,p+vec2(-2.4,2.4))*.3;
  a+=shadow;

  // What scratching leaves behind where it was not thorough: a grey smear
  // on the card, and rolled-up crumbs of coating.
  float thin=(1.-foil)*smoothstep(.12,.4,s)*(1.-smoothstep(.6,.99,s))*(1.-step(.001,uFinish));
  float smear=thin*(.08+.3*vnoise(p*.7)*vnoise(vec2(p.x*.2,p.y*1.4)));
  outc+=vec3(.52,.53,.55)*smear*(1.-a); a+=smear*(1.-a);
  vec4 b=beads(p/3.3);
  float crumb=smoothstep(.3,.16,b.z)*step(.7,b.w)*thin;
  outc+=vec3(.36,.37,.39)*(.8+.5*clamp(-b.x-b.y,0.,1.))*crumb*(1.-a); a+=crumb*(1.-a);
  // The tooth of the card itself.
  float paper=(1.-foil)*.035*vnoise(p*1.7);
  a+=paper*(1.-a);
  outColor=vec4(outc,a);
}`;

const rnd = (a, b) => a + Math.random() * (b - a);
const silver = () => { const v = rnd(0.55, 0.8); return [v, v, v * 1.03]; };

function flake(ctx, x, y, vx, vy, delay = 0) {
  const s = rnd(2.5, 7);
  ctx.sprite({
    kind: 0, x, y, w: s, h: s * rnd(0.6, 1.2), rot: rnd(0, 6.3), vr: rnd(-14, 14),
    vx, vy, g: 1100, drag: 1.2, color: silver(), life: rnd(1, 1.9), fade: 0.25, delay,
  });
}

export default {
  name: 'scratch',
  instruction: 'Scratch back and forth with your finger. Keep going to uncover it all.',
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
    if (ctx.sample(b.x, b.y) > 200) return;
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
