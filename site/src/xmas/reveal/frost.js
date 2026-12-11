// 2. Frosted window. Mask r = melt.
// The frost itself is computed, not stored: plumes of fern frost fan out from
// nucleation points placed differently on every load. A growth front runs
// along each spine and then out along its barbs, and rime closes in behind.
import { HEAD, NOISE, UNIFORMS, BEADS, SCENE } from './glsl.js';
import { beadStroke, updateDrops } from './drops.js';

const sim = `${HEAD}${UNIFORMS}
void main(){
  vec4 m=texture(uMask,vUv);
  // Warmth soaks a little way past where the finger was, then stops: a soft
  // wet skirt round every trail that does not keep spreading.
  float mb=(texture(uMask,vUv+vec2(uTexel.x,0.)).r+texture(uMask,vUv-vec2(uTexel.x,0.)).r
           +texture(uMask,vUv+vec2(0.,uTexel.y)).r+texture(uMask,vUv-vec2(0.,uTexel.y)).r)*.25;
  outColor=vec4(max(m.r,mb*.95-.006),0.,0.,1.);
}`;

const stamp = `
float stampValue(float d,float r,float along,float across,float seed){
  float rr=r*(.85+.3*vnoise(vec2(along*.05,seed*5.)));
  return smoothstep(rr,rr*.3,d);
}`;

const display = `${HEAD}${NOISE}${UNIFORMS}${BEADS}${SCENE}
// One layer of fern frost. x: height of the crystal here, y: how far the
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
  float r=length(v), h=hash12(id+uSeed);
  float lean=h*6.2832;                                         // the way this plume fans
  float ang=atan(v.y,v.x)+(hash12(id+7.)-.5)*r*.02-lean;       // spines curve as they go
  float K=8.+floor(h*5.);
  float t=ang*K/6.2832, fa=fract(t)-.5, sid=floor(t);
  // Every spine has its own length, and those on the lee side stay short,
  // so a crystal is a lopsided plume rather than a star.
  float fan=.5+.5*cos(ang);
  float len=cell*(.3+.75*hash12(id+sid*.37+2.))*mix(.3,1.15,fan*fan);
  float rn=r/len;
  float alive=smoothstep(1.,.86,rn);
  float across=abs(fa)*6.2832/K*r;
  float wob=vnoise(p/9.+salt);
  float spine=smoothstep(2.8*(1.-.7*rn)+wob,0.,across)*(.8+.2*wob);
  // Barbs leave the spine at an angle, longest mid-way, like the vane of a feather.
  float along=r-across*.62;
  float reach=cell*.2*pow(sin(clamp(rn,0.,1.)*3.1416),.6)*(.55+.9*wob);
  float barb=smoothstep(.27,0.,abs(fract(along/(cell*.05)+h)-.5))*smoothstep(reach,reach*.2,across);
  float fine=smoothstep(.3,0.,abs(fract(along/(cell*.019))-.5))*smoothstep(reach*.55,0.,across)*.55;
  return vec2(max(spine,max(barb,fine))*alive,r+across*1.7);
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
float meltAt(vec2 uv){ return texture(uMask,uv).r; }
void main(){
  vec2 p=vUv*uSize;
  float melt=meltAt(vUv);
  vec2 A=fern(p,215.,0.), B=fern(p+31.,98.,19.), C=fern(p+77.,46.,41.);
  float grow=uTime*105.;
  float tB=B.y*1.5+70., tC=C.y*2.2+150.;
  float H=max(A.x*smoothstep(0.,18.,grow-A.y),max(B.x*smoothstep(0.,18.,grow-tB)*.75,C.x*smoothstep(0.,18.,grow-tC)*.45));
  // Rime closes over behind the crystals; opaque once it has.
  float haze=smoothstep(0.,70.,grow-40.-min(A.y,min(tB,tC)));
  haze=max(haze,smoothstep(2.7,3.3,uTime));
  float cover=max(H,haze);

  // Light it as a surface: crystals stand proud of the rime and catch the room light.
  float height=H+.05*fbm(p/4.)*haze;
  vec2 g=vec2(dFdx(height),dFdy(height))*uScale;
  vec3 n=normalize(vec3(-g*6.,1.)), L=normalize(vec3(-.5,.6,.62));
  float diff=clamp(dot(n,L),0.,1.);
  // Thin rime is blue-grey and lets the lights outside glow through; thick crystal is white.
  vec3 thin=vec3(.52,.64,.80)+glow(vUv)*.3+.06*fbm(p/60.);
  vec3 col=mix(thin,vec3(.93,.96,1.),smoothstep(.04,.7,H));
  col*=.66+.5*diff;
  col+=.6*pow(clamp(reflect(-L,n).z,0.,1.),26.)*smoothstep(.08,.6,H);
  // Glitter: single facets flashing as the light catches them.
  float facet=hash12(floor(p*1.6));
  col+=1.3*pow(vnoise(p*1.9),10.)*(.5+.5*sin(uTime*2.+facet*40.))*cover;
  float a=cover;

  // Melting, from the outside of a trail inwards:
  // 1. frost warms and goes glassy and dark before it lets go,
  float glassy=smoothstep(.04,.3,melt);
  col=mix(col,col*vec3(.5,.64,.84)+.04,glassy*.65);
  // 2. then it is gone,
  float open=smoothstep(.3,.62,melt);
  a*=1.-open;
  // 3. leaving a film of meltwater at the edge that bends the clue behind it,
  vec2 e=uTexel*2.;
  vec2 mg=vec2(meltAt(vUv+vec2(e.x,0.))-meltAt(vUv-vec2(e.x,0.)),meltAt(vUv+vec2(0.,e.y))-meltAt(vUv-vec2(0.,e.y)));
  float film=smoothstep(.12,.4,melt)*(1.-smoothstep(.62,.92,melt))*cover;
  vec3 water=mix(scene(vUv-mg*vec2(17.)/uSize),vec3(.7,.82,.94),.12);
  water+=.75*pow(clamp(dot(normalize(vec3(mg*8.,.45)),L),0.,1.),16.);
  col=mix(col,water,film*(1.-a*.5));
  a=max(a,film*.92);
  // 4. and beads of water on the cleared glass, thickest near the ice.
  vec4 b=beads(p/6.2);
  float br=.36*step(.4,b.w)*(.45+.6*b.w);
  float beadA=smoothstep(br,br*.72,b.z)*smoothstep(.66,.86,melt)*(1.-smoothstep(.985,1.,melt))*cover;
  vec2 bn=-b.xy/max(br,.01);
  vec3 lens=scene(vUv+bn*vec2(4.)/uSize)*(1.-.45*smoothstep(.3,1.,dot(bn,bn))*smoothstep(-.3,.7,bn.y));
  lens+=1.2*pow(max(dot(normalize(vec3(bn,.7)),L),0.),40.)+.25*smoothstep(.4,1.,dot(bn,bn))*smoothstep(0.,-.9,bn.y);
  col=mix(col,lens,beadA*(1.-a));
  a=max(a,beadA);

  drops(col,a,cover*(1.-open));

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
  instruction: 'Rub the frost with your finger to melt it. Keep rubbing.',
  maskMax: 448,
  drops: true,
  lights: true,
  introMs: 3300,
  finishSeconds: 1.5,
  coverage: { channel: 0, threshold: 110 },
  sim, display,
  stamp: { glsl: stamp, blend: 'max', channels: [true, false, false, false] },
  radius: 30,

  onDown(ctx, p) { ctx.stamp(p.x, p.y, p.x, p.y, this.radius, 0.8); },
  onMove(ctx, a, b, dist) {
    ctx.stamp(a.x, a.y, b.x, b.y, this.radius, 1);
    beadStroke(ctx, a, b, dist, this.radius * 0.9, 0.2);   // meltwater gathers and drips
  },
  update(ctx, dt) {
    // A resting finger keeps warming the glass.
    if (ctx.down && !ctx.finishing) ctx.stamp(ctx.pointer.x, ctx.pointer.y, ctx.pointer.x, ctx.pointer.y, this.radius * 1.15, 0.9);
    updateDrops(ctx, dt, 0.42);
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
