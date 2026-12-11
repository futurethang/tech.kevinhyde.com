// 4. Invisible ink over a candle. Hold, don't wipe.
// Mask r = how hot the paper is right now, g = how far the ink has developed
// (never goes back), b = scorch on the paper itself.
import { HEAD, NOISE, UNIFORMS } from './glsl.js';

const sim = `${HEAD}${NOISE}${UNIFORMS}
void main(){
  vec4 m=texture(uMask,vUv);
  float hb=(texture(uMask,vUv+vec2(uTexel.x,0.)).r+texture(uMask,vUv-vec2(uTexel.x,0.)).r
           +texture(uMask,vUv+vec2(0.,uTexel.y)).r+texture(uMask,vUv-vec2(0.,uTexel.y)).r)*.25;
  // Heat spreads through the sheet and leaks away.
  float heat=mix(m.r,hb,.4);
  heat=max(heat*exp(-uDt*1.15)-.55/255.,0.);
  float dither=hash12(gl_FragCoord.xy+uFrame*2.3)/255.;
  // The ink only turns where the heat lingers.
  float dev=m.g+uDt*1.9*smoothstep(.12,.55,heat)+dither*step(.2,heat);
  float scorch=m.b+uDt*.3*smoothstep(.72,1.,heat)*(.35+1.3*vnoise(vUv*uSize/17.))+dither*step(.8,heat);
  outColor=vec4(heat,min(dev,1.),min(scorch,1.),1.);
}`;

const stamp = `
float stampValue(float d,float r,float along,float across,float seed){
  return exp(-d*d/(r*r*.32));
}`;

const display = `${HEAD}${NOISE}${UNIFORMS}
void main(){
  vec2 p=vUv*uSize;
  vec2 rel=p-uPointer;                         // from the flame

  // Heat shimmer: the air above the flame wobbles what you see through it.
  float column=exp(-pow(rel.x/64.,2.))*smoothstep(-10.,70.,rel.y)*exp(-max(rel.y,0.)/300.);
  vec2 wob=vec2(sin(rel.y*.085-uTime*9.+vnoise(p*.03+uTime)*6.),cos(rel.y*.06-uTime*7.))*column*uHold*2.4;
  vec2 uv=vUv+wob/uSize;
  vec2 pp=uv*uSize;
  vec4 m=texture(uMask,uv);
  float dev=max(m.g,uFinish*4.);

  // Parchment.
  float blot=fbm(pp/95.), fibre=fbm(pp/2.6);
  vec3 col=mix(vec3(.83,.74,.55),vec3(.95,.89,.72),blot);
  col*=.93+.11*fibre;
  col*=1.-.035*smoothstep(.6,.9,vnoise(vec2(pp.x*.03,pp.y*.9))); // long fibres
  float dEdge=min(min(uv.x,1.-uv.x)*uSize.x,min(uv.y,1.-uv.y)*uSize.y);
  col*=mix(.68,1.,smoothstep(0.,70.,dEdge+26.*fbm(pp/30.)));   // foxed edges

  // The paper itself toasts, with a darker tide line at the edge of the scorch.
  float sc=m.b;
  col=mix(col,col*vec3(.78,.62,.42),smoothstep(0.,.8,sc)*.75);
  float tide=smoothstep(.1,.26,sc)*(1.-smoothstep(.26,.5,sc));
  col*=1.-.28*tide*(.5+fibre);

  // Lemon-juice writing: nearly nothing until warmed, then tan, then brown.
  float T=texture(uAux,uv).r, halo=texture(uAux,uv).b;
  float thr=.3+.45*vnoise(pp/6.);
  float shown=smoothstep(thr-.25,thr+.25,dev*1.25);
  vec3 inkc=mix(vec3(.70,.52,.24),vec3(.23,.11,.04),smoothstep(.25,1.,dev));
  col*=1.-.02*T;
  col*=1.-.3*halo*shown*(1.-T);                // scorched halo round each stroke
  col=mix(col,inkc,T*shown*.96);

  // Candlelight: everything is lit from the flame, and hot paper glows.
  float flick=.9+.1*vnoise(vec2(uTime*9.,1.))+.05*sin(uTime*23.);
  float light=exp(-dot(rel,rel)/(2.*250.*250.))*flick;
  col*=mix(vec3(.50,.47,.52),vec3(1.12,1.02,.84),clamp(light*.9+.28,0.,1.));
  col+=vec3(1.,.42,.08)*m.r*m.r*.22;

  // The flame.
  vec2 q=rel/vec2(12.,36.);
  q.x+=sin(q.y*3.+uTime*11.)*.13*q.y+(vnoise(vec2(uTime*6.,q.y*2.))-.5)*.35*q.y;
  float wdt=(1.-smoothstep(0.,1.5,q.y))*smoothstep(-.3,.2,q.y);
  float fl=smoothstep(wdt,wdt*.25,abs(q.x))*step(-.3,q.y)*step(.001,wdt);
  vec3 fc=mix(vec3(1.,.5,.08),vec3(1.,.95,.7),smoothstep(.2,.9,fl));
  fc=mix(vec3(.25,.4,1.),fc,smoothstep(-.25,.25,q.y));
  col+=vec3(1.,.55,.15)*.3*exp(-dot(rel-vec2(0.,20.),rel-vec2(0.,20.))/2400.)*flick;
  col=mix(col,fc,fl);

  // Flourish: the sheet catches and burns outward from the hot spot.
  float a=1.;
  if(uFinish>0.){
    float dist=length(p-uOrigin)/length(uSize)+(fbm(p/34.)-.5)*.3;
    float burn=uFinish*1.5-.12-dist;
    col*=mix(1.,.12,smoothstep(-.11,-.03,burn));
    col=mix(col,vec3(1.6,.75,.15),smoothstep(-.035,-.004,burn));
    a=1.-smoothstep(-.004,.012,burn);
  }
  outColor=vec4(col*a,a);
}`;

const rnd = (a, b) => a + Math.random() * (b - a);
const LIFT = 62; // heat rises: the hot spot sits above the flame, clear of the finger

export default {
  name: 'candle',
  instruction: 'Press and hold to warm the paper',
  maskMax: 384,
  finishSeconds: 1.7,
  coverage: { channel: 1, threshold: 96 },
  tightRegion: true, // progress is measured over the lines of writing only
  sim, display,
  stamp: { glsl: stamp, blend: 'add', channels: [true, false, false, false] },

  init(ctx) { ctx.flame = { x: ctx.W / 2, y: ctx.H - 70 }; ctx.sparkT = 0; },
  // The flame eases toward the finger, and sits just above it so it can be seen.
  pointerUniform: (ctx) => ctx.flame,
  update(ctx, dt) {
    const tx = ctx.pointer.x, ty = ctx.pointer.y - 14;
    const k = Math.min(1, dt * (ctx.down ? 14 : 5));
    ctx.flame.x += (tx - ctx.flame.x) * k;
    ctx.flame.y += (ty - ctx.flame.y) * k;
    if (ctx.down && !ctx.finishing) {
      ctx.stamp(ctx.flame.x, ctx.flame.y - LIFT, ctx.flame.x, ctx.flame.y - LIFT, 84, dt * 3.4);
    }
    if (ctx.finishing) {
      ctx.sparkT -= dt;
      while (ctx.sparkT < 0) {
        ctx.sparkT += 0.012;
        ctx.sprite({
          kind: 2, x: rnd(0, ctx.W), y: rnd(0, ctx.H), w: 7, h: 7, vx: rnd(-30, 30), vy: rnd(-220, -60), g: -60,
          color: [1, rnd(0.45, 0.8), 0.15], life: rnd(0.5, 1.2), fade: 0.4,
        });
      }
    }
  },
  audioLevel: (ctx) => (ctx.down ? 1 : 0.25),
  finishOrigin: (ctx) => ({ x: ctx.flame.x, y: ctx.flame.y - LIFT }),
};
