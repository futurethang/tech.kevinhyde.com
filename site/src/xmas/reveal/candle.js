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
  float scorch=m.b+uDt*.16*smoothstep(.72,1.,heat)*(.35+1.3*vnoise(vUv*uSize/17.))+dither*step(.8,heat);
  outColor=vec4(heat,min(dev,1.),min(scorch,1.),1.);
}`;

const stamp = `
float stampValue(float d,float r,float along,float across,float seed){
  return exp(-d*d/(r*r*.32));
}`;

const display = `${HEAD}${NOISE}${UNIFORMS}
uniform sampler2D uPhoto;
void main(){
  vec2 p=vUv*uSize;
  vec2 rel=p-uPointer;                         // from the flame
  float d2=dot(rel,rel);

  // Heat shimmer: the air above the flame wobbles what you see through it.
  float column=exp(-pow(rel.x/64.,2.))*smoothstep(-10.,70.,rel.y)*exp(-max(rel.y,0.)/300.);
  vec2 wob=vec2(sin(rel.y*.085-uTime*9.+vnoise(p*.03+uTime)*6.),cos(rel.y*.06-uTime*7.))*column*uHold*2.4;
  vec2 uv=vUv+wob/uSize;
  vec2 pp=uv*uSize;
  vec4 m=texture(uMask,uv);
  float heat=m.r, dev=max(m.g,uFinish*4.), sc=m.b;

  // Paper: how the pulp settled, its tooth, loose fibres at every angle, foxing.
  float form=fbm(pp/70.), tooth=fbm(pp/1.7), fib=0.;
  for(int i=0;i<3;i++){
    float an=float(i)*1.05+.4;
    vec2 dir=vec2(cos(an),sin(an));
    fib+=smoothstep(.7,.92,vnoise(vec2(dot(pp,dir)*.045+float(i)*7.,dot(pp,vec2(-dir.y,dir.x))*1.3)));
  }
  vec3 col=mix(vec3(.79,.70,.51),vec3(.93,.87,.70),form);
  col*=(.94+.09*tooth)*(1.-.055*fib);
  float fox=smoothstep(.8,.87,vnoise(pp/14.+3.))*smoothstep(.5,.7,fbm(pp/50.+9.));
  col=mix(col,col*vec3(.84,.70,.50),fox*.35);
  float dEdge=min(min(uv.x,1.-uv.x)*uSize.x,min(uv.y,1.-uv.y)*uSize.y);
  col*=mix(.66,1.,smoothstep(0.,70.,dEdge+26.*fbm(pp/30.)));

  // The sheet itself toasts where the heat sits: tan, a darker tide line at
  // the edge of the scorch, and the start of char if the flame is left there.
  col=mix(col,col*vec3(.78,.62,.42),smoothstep(0.,.85,sc)*.5);
  float tide=smoothstep(.1,.26,sc)*(1.-smoothstep(.26,.5,sc));
  col*=1.-.18*tide*(.5+tooth);
  col=mix(col,vec3(.10,.07,.05),smoothstep(.85,1.,sc)*.12*(.5+tooth));
  col+=vec3(1.,.4,.05)*smoothstep(.85,1.,sc)*heat*pow(vnoise(pp*.8+uTime*2.),6.)*1.5;

  // Lemon-juice writing, feathered a little into the fibres. Nearly nothing
  // until warmed, then tan, then brown. A photo browns in the same way.
  vec2 bleed=(vec2(vnoise(pp*.6),vnoise(pp*.6+31.))-.5)*1.6/uSize;
  float T=max(texture(uAux,uv).r,texture(uAux,uv+bleed).r*.8), halo=texture(uAux,uv).b;
  vec4 ph=texture(uPhoto,uv);
  float thr=.3+.45*vnoise(pp/6.);
  float shown=smoothstep(thr-.25,thr+.25,dev*1.25);
  vec3 inkc=mix(vec3(.70,.52,.24),vec3(.22,.11,.04),smoothstep(.25,1.,dev))*(.9+.2*tooth);
  col*=1.-.3*halo*shown*(1.-T);                // scorched halo round each stroke
  col=mix(col,inkc,T*shown*.96);
  // The photo comes up evenly, as a sepia print.
  vec3 sepia=mix(vec3(.24,.13,.06),col*1.03,pow(dot(ph.rgb,vec3(.3,.59,.11)),.6));
  col=mix(col,sepia,ph.a*smoothstep(.2,.8,dev));

  // Candlelight: everything is lit from the flame; close to it the light
  // comes through the sheet and shows the pulp; hot paper glows.
  float flick=.9+.1*vnoise(vec2(uTime*9.,1.))+.05*sin(uTime*23.);
  float light=exp(-d2/(2.*260.*260.))*flick;
  col*=mix(vec3(.42,.40,.46),vec3(1.14,1.02,.82),clamp(light*.95+.25,0.,1.));
  col+=vec3(1.,.62,.25)*exp(-d2/(2.*70.*70.))*(.25+.5*form)*.5*flick;
  // Dried juice glints faintly where the light grazes it: a hint of where to warm.
  col+=vec3(1.,.9,.7)*T*(1.-shown)*exp(-d2/(2.*120.*120.))*.1;
  col+=vec3(1.,.42,.08)*heat*heat*.22;
  // A thread of smoke once the paper above the flame is properly hot.
  float hot=smoothstep(.5,1.,texture(uMask,(uPointer+vec2(0.,62.))/uSize).r);
  float smoke=fbm(vec2(rel.x/34.+vnoise(vec2(uTime*.7,rel.y/90.))*1.5,rel.y/70.-uTime*1.6))*column*uHold*hot;
  col=mix(col,vec3(.76,.75,.77),smoke*.4);

  // The flame: blue at the base, a dark cone round the wick, white-yellow body.
  vec2 q=rel/vec2(13.,40.);
  q.x+=sin(q.y*3.+uTime*11.)*.12*q.y+(vnoise(vec2(uTime*6.,q.y*2.))-.5)*.35*q.y;
  float wdt=(1.-smoothstep(0.,1.5,q.y))*smoothstep(-.3,.25,q.y);
  float body=smoothstep(wdt,wdt*.2,abs(q.x))*step(-.3,q.y)*step(.001,wdt);
  vec3 fc=mix(vec3(1.,.45,.05),vec3(1.,.93,.62),smoothstep(.15,.85,body));
  fc=mix(fc,vec3(1.,1.,.95),smoothstep(.8,1.,body)*smoothstep(.1,.5,q.y));
  fc=mix(vec3(.15,.3,1.),fc,smoothstep(-.3,.2,q.y));
  fc=mix(fc,vec3(.35,.2,.35),.55*smoothstep(.5,0.,length((q-vec2(0.,.08))*vec2(2.6,3.2))));
  col+=vec3(1.,.55,.15)*.35*exp(-dot(rel-vec2(0.,22.),rel-vec2(0.,22.))/2600.)*flick;
  col=mix(col,fc,body);
  col=mix(col,vec3(.08),.9*smoothstep(1.3,.5,abs(rel.x))*step(-9.,rel.y)*step(rel.y,2.));

  // Only when the page is asked to skip the effect: the sheet catches and burns away.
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
  instruction: 'Press and hold, then drag slowly. Writing appears where the paper warms.',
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
