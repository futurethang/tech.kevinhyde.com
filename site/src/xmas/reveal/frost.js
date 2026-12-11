// 2. Frosted window. Mask r = melt.
// The frost itself is computed, not stored: fern crystals radiate from
// nucleation points that are placed differently on every load, and a growth
// front sweeps out along each spine and then along its barbs.
import { HEAD, NOISE, UNIFORMS } from './glsl.js';

const sim = `${HEAD}${UNIFORMS}
void main(){
  vec4 m=texture(uMask,vUv);
  // Melt spreads a touch each frame, which is what gives trails their soft wet edge.
  float mb=(texture(uMask,vUv+vec2(uTexel.x,0.)).r+texture(uMask,vUv-vec2(uTexel.x,0.)).r
           +texture(uMask,vUv+vec2(0.,uTexel.y)).r+texture(uMask,vUv-vec2(0.,uTexel.y)).r)*.25;
  outColor=vec4(mix(m.r,mb,.3),0.,0.,1.);
}`;

const stamp = `
float stampValue(float d,float r,float along,float across,float seed){
  float rr=r*(.85+.3*vnoise(vec2(along*.05,seed*5.)));
  return smoothstep(rr,rr*.25,d);
}`;

const display = `${HEAD}${NOISE}${UNIFORMS}
vec3 scene(vec2 uv){ return mix(uBg,uInk,texture(uAux,uv).r); }
// One layer of fern frost. x: brightness of the crystal here, y: how far the
// growth front must travel to reach this point (px).
vec2 fern(vec2 p,float cell,float salt){
  vec2 q=p/cell, g=floor(q), f=fract(q), br=vec2(0.), id=vec2(0.);
  float best=9.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)), r=o+hash22(g+o+uSeed+salt)-f;
    float d=dot(r,r);
    if(d<best){ best=d; br=r; id=g+o+salt; }
  }
  vec2 v=-br*cell;
  float r=length(v);
  float h=hash12(id+uSeed);
  float K=5.+floor(h*4.);                                    // spines per crystal
  float ang=atan(v.y,v.x)+h*6.2832+(hash12(id+7.)-.5)*r*.012; // each crystal curls a little
  float fa=fract(ang*K/6.2832)-.5;
  float across=abs(fa)*6.2832/K*r;                           // distance from the nearest spine
  float wob=vnoise(p/9.+salt);
  float spine=smoothstep(2.4+wob,0.,across)*(.75+.25*wob);
  // Barbs leave the spine at an angle, longer further out, like a feather.
  float along=r-across*.62;
  float reach=min(r*.5,cell*.2)*(.5+wob);
  float barb=smoothstep(.26,0.,abs(fract(along/(cell*.055)+h)-.5))*smoothstep(reach,reach*.25,across);
  float fine=smoothstep(.3,0.,abs(fract(along/(cell*.021))-.5))*smoothstep(reach*.5,0.,across)*.55;
  return vec2(max(spine,max(barb,fine)),r+across*1.7);
}
// Voronoi shards for the shatter: xy = cell id, z = distance to the nearest edge
vec3 shards(vec2 p){
  vec2 g=floor(p), f=fract(p), id=vec2(0.), mr=vec2(0.);
  float md=8.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)), r=o+hash22(g+o)-f;
    float d=dot(r,r);
    if(d<md){ md=d; mr=r; id=g+o; }
  }
  md=8.;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){
    vec2 o=vec2(float(i),float(j)), r=o+hash22(g+o)-f;
    if(dot(mr-r,mr-r)>.0001) md=min(md,dot(.5*(mr+r),normalize(r-mr)));
  }
  return vec3(id,md);
}
void main(){
  vec2 p=vUv*uSize;
  vec4 m=texture(uMask,vUv);
  vec2 big=fern(p,175.,0.), small=fern(p+31.,74.,19.);
  float grow=uTime*92.;
  float vBig=smoothstep(0.,16.,grow-big.y), vSmall=smoothstep(0.,16.,grow-60.-small.y*1.6);
  float feather=max(big.x*vBig,small.x*vSmall*.7);
  // Rime haze closes over behind the crystals; opaque once it has.
  float haze=smoothstep(0.,70.,grow-30.-min(big.y,small.y*1.6+60.));
  haze=max(haze,smoothstep(2.6,3.2,uTime));
  float cover=max(feather,haze);
  vec2 grad=vec2(dFdx(feather),dFdy(feather))*uSize.x/390.;

  vec3 col=mix(vec3(.63,.75,.88)+.07*fbm(p/70.),vec3(.99,1.,1.),smoothstep(.05,.8,feather));
  col+=.4*clamp(dot(grad,vec2(-.7,.7))*2.,-.35,1.);
  // Glitter: individual crystals catching the light.
  float glit=pow(vnoise(p*1.9),9.)*(.5+.5*sin(uTime*2.+hash12(floor(p*1.9))*40.));
  col+=glit*2.*cover;
  float a=cover;

  // Melt.
  float melt=m.r;
  float open=smoothstep(.22,.7,melt);
  a*=1.-open;
  // The wet edge of a trail: a film of meltwater that bends the clue behind it.
  vec2 mg=vec2(texture(uMask,vUv+vec2(uTexel.x*2.,0.)).r-texture(uMask,vUv-vec2(uTexel.x*2.,0.)).r,
               texture(uMask,vUv+vec2(0.,uTexel.y*2.)).r-texture(uMask,vUv-vec2(0.,uTexel.y*2.)).r);
  float wet=smoothstep(.06,.3,melt)*(1.-smoothstep(.55,.97,melt))*cover;
  vec3 water=scene(vUv-mg*vec2(15.)/uSize);
  water=mix(water,vec3(.75,.86,.95),.16);
  water+=.5*pow(clamp(dot(normalize(vec3(mg*6.,.5)),normalize(vec3(-.5,.6,.6))),0.,1.),10.);
  col=mix(col,water,wet*(1.-a*.6));
  a=max(a,wet*.9);

  // Flourish: cracks race out from the last touch, then the pane falls apart.
  if(uFinish>0.){
    vec3 v=shards(p/78.);
    float reach=length(p-uOrigin)/length(uSize);
    float crack=smoothstep(.05,0.,v.z)*step(reach,uFinish*3.2);
    col=mix(col,vec3(1.),crack*.9);
    a=max(a,crack*cover*(1.-open)*.9);
    float t=(uFinish-.22)/.78*1.5-hash12(v.xy)*.4-reach*.35;
    float gone=smoothstep(0.,.5,t);
    a*=step(gone*.62,v.z)*(1.-smoothstep(.35,1.,t));
    col+=.5*smoothstep(0.,.2,t)*(1.-gone);
  }
  outColor=vec4(col*a,a);
}`;

const rnd = (a, b) => a + Math.random() * (b - a);

export default {
  name: 'frost',
  instruction: 'Melt the frost with your finger',
  maskMax: 448,
  introMs: 3300,
  finishSeconds: 1.5,
  coverage: { channel: 0, threshold: 110 },
  sim, display,
  stamp: { glsl: stamp, blend: 'max', channels: [true, false, false, false] },
  radius: 34,

  onDown(ctx, p) { ctx.stamp(p.x, p.y, p.x, p.y, this.radius, 0.8); },
  onMove(ctx, a, b) { ctx.stamp(a.x, a.y, b.x, b.y, this.radius, 1); },
  update(ctx, dt) {
    // A resting finger keeps warming the glass.
    if (ctx.down && !ctx.finishing) ctx.stamp(ctx.pointer.x, ctx.pointer.y, ctx.pointer.x, ctx.pointer.y, this.radius * 1.15, 0.9);
  },
  audioLevel: (ctx) => (ctx.down ? Math.min(1, 0.25 + ctx.speed / 700) : 0),
  onFinish(ctx) {
    const [ox, oy] = [ctx.pointer.x, ctx.pointer.y];
    const diag = Math.hypot(ctx.W, ctx.H);
    for (let i = 0; i < 90; i++) {
      const x = rnd(0, ctx.W), y = rnd(0, ctx.H), s = rnd(14, 46);
      ctx.sprite({
        kind: 1, x, y, w: s, h: s * rnd(0.8, 1.6), rot: rnd(0, 6.3), vr: rnd(-5, 5),
        vx: rnd(-40, 40) + (x - ox) * 0.25, vy: rnd(-120, 20), g: 1500,
        color: [rnd(0.78, 0.9), rnd(0.88, 0.96), 1], a: rnd(0.5, 0.9), life: 2.2, fade: 0.4,
        delay: 0.33 + (Math.hypot(x - ox, y - oy) / diag) * 0.6 + rnd(0, 0.25),
      });
    }
  },
};
