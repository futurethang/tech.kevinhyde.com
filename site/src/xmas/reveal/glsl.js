// GLSL shared by every program.

export const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

export const NOISE = `
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
`;

// Scattered beads of water. xy: vector to the nearest bead centre (in cells),
// z: distance to it, w: that bead's random id.
export const BEADS = `
vec4 beads(vec2 p){
  vec2 g=floor(p), f=fract(p), br=vec2(0.); float md=9., id=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)), r=o+hash22(g+o)-f; float d=dot(r,r);
    if(d<md){ md=d; br=r; id=hash12(g+o+.5); }
  }
  return vec4(br,sqrt(md),id);
}
`;

// What is behind the cover, rebuilt in the shader so that water can bend it:
// the page colour, the lights outside the window, the photo and the clue text.
// team.js paints the same lights into the page background.
export const SCENE = `
uniform sampler2D uPhoto;
uniform vec4 uLight[8];     // xy: position (uv), z: radius (px), w: strength
uniform vec3 uLightCol[8];
vec3 scene(vec2 uv){
  vec3 c=uBg; vec2 p=uv*uSize;
  for(int i=0;i<8;i++){
    float d=distance(p,uLight[i].xy*uSize), r=uLight[i].z;
    c=mix(c,uLightCol[i],uLight[i].w*exp(-d*d/(r*r)));
  }
  vec4 ph=texture(uPhoto,uv);
  c=mix(c,ph.rgb,ph.a);
  return mix(c,uInk,texture(uAux,uv).r);
}
// The same lights, smeared wide: what they do to fog or ice in front of them.
vec3 glow(vec2 uv){
  vec3 c=vec3(0.); vec2 p=uv*uSize;
  for(int i=0;i<8;i++){
    float d=distance(p,uLight[i].xy*uSize), r=uLight[i].z*2.3;
    c+=uLightCol[i]*uLight[i].w*exp(-d*d/(r*r));
  }
  return c;
}
// Running drops are lenses: an upside-down miniature of the scene, a dark
// upper rim, a bright crescent below, one hard highlight, a soft shadow.
void drops(inout vec3 col,inout float a,float shade){
  vec4 d=texture(uDrops,vUv);
  float sh=texture(uDrops,vUv+vec2(-1.6,2.2)/uSize).a*(1.-d.a);
  col*=1.-.3*sh*shade;
  if(d.a<.01) return;
  vec2 n=d.rg*2.-1.;
  float rad=d.b*40., rim=dot(n,n), h=sqrt(max(0.,1.-rim));
  vec3 through=scene(vUv-n*rad*1.75/uSize);
  through=mix(through,col,.3*shade);
  through*=mix(1.,.3,smoothstep(.45,1.,rim)*smoothstep(-.3,.7,n.y));
  through+=vec3(.85,.92,1.)*.55*smoothstep(.5,1.,rim)*smoothstep(0.,-.9,n.y)*(.35+.65*shade);
  through+=1.5*pow(max(dot(normalize(vec3(n*.9,h+.2)),normalize(vec3(-.45,.55,.7))),0.),70.);
  col=mix(col,through,d.a);
  a=mix(a,1.,d.a*.97);
}
`;

// Uniforms the engine fills in for the sim and display programs.
// Positions are in CSS pixels with y pointing UP (p = vUv * uSize).
export const UNIFORMS = `
uniform sampler2D uMask;   // the finger-paint mask (ping-pong target)
uniform sampler2D uAux;    // r: clue text, g: big team letter (soft), b: blurred clue text
uniform sampler2D uDrops;  // steam only: rg normal, b thickness, a coverage
uniform vec2 uSize;        // stage size, CSS px
uniform vec2 uTexel;       // one mask texel in uv
uniform float uTime;       // seconds since start
uniform float uDt;
uniform float uFrame;
uniform float uFinish;     // 0 until the flourish starts, then 0..1
uniform vec2 uOrigin;      // where the flourish starts
uniform vec2 uPointer;     // last pointer position
uniform float uHold;       // 0..1, eased, 1 while a finger is down
uniform vec2 uSeed;        // random per page load
uniform float uScale;      // canvas pixels per CSS pixel
uniform vec3 uBg;          // page colours under the cover
uniform vec3 uInk;
in vec2 vUv;
out vec4 outColor;
`;

export const FULLSCREEN_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
out vec2 vUv;
void main(){ vUv=aQuad*.5+.5; gl_Position=vec4(aQuad,0.,1.); }
`;

// A brush stroke segment drawn as an instanced quad into the mask.
export const STAMP_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aSeg;   // a.xy, b.xy
layout(location=2) in vec3 aPar;   // radius, strength, seed
uniform vec2 uSize;
out vec2 vP;
flat out vec4 vSeg;
flat out vec3 vPar;
void main(){
  vec2 lo=min(aSeg.xy,aSeg.zw)-aPar.x-2., hi=max(aSeg.xy,aSeg.zw)+aPar.x+2.;
  vec2 p=mix(lo,hi,aQuad*.5+.5);
  vP=p; vSeg=aSeg; vPar=aPar;
  gl_Position=vec4(p/uSize*2.-1.,0.,1.);
}
`;

// Each effect supplies: float stampValue(float d, float r, float along, float across, float seed)
export const stampFS = (body) => `${HEAD}${NOISE}
in vec2 vP;
flat in vec4 vSeg;
flat in vec3 vPar;
out vec4 outColor;
${body}
void main(){
  vec2 a=vSeg.xy, ab=vSeg.zw-vSeg.xy;
  float L=length(ab);
  vec2 dir=L>.001?ab/L:vec2(1.,0.);
  vec2 ap=vP-a;
  float along=dot(ap,dir), across=dot(ap,vec2(-dir.y,dir.x));
  float d=length(ap-dir*clamp(along,0.,L));
  outColor=vec4(stampValue(d,vPar.x,along+vPar.z*311.,across,vPar.z)*vPar.y);
}
`;

// Loose particles: foil flakes, ice shards, sparks.
export const SPRITE_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aBox;    // x, y, w, h
layout(location=2) in vec4 aColor;  // premultiplied by the shader
layout(location=3) in vec3 aMisc;   // rotation, kind, seed
uniform vec2 uSize;
out vec2 vQ;
flat out vec4 vColor;
flat out vec3 vMisc;
void main(){
  float c=cos(aMisc.x), s=sin(aMisc.x);
  vec2 q=aQuad*aBox.zw*.5;
  vec2 p=aBox.xy+vec2(q.x*c-q.y*s,q.x*s+q.y*c);
  vQ=aQuad; vColor=aColor; vMisc=aMisc;
  gl_Position=vec4(p/uSize*2.-1.,0.,1.);
}
`;

export const SPRITE_FS = `${HEAD}
in vec2 vQ;
flat in vec4 vColor;
flat in vec3 vMisc;
out vec4 outColor;
void main(){
  float r=length(vQ), ang=atan(vQ.y,vQ.x), seed=vMisc.z;
  vec3 col=vColor.rgb; float a=0.;
  if(vMisc.y<.5){            // scratch-off shaving: tumbles, silver on top, dull underneath
    float tumble=cos(vMisc.x*1.7+seed*10.);
    vec2 q=vec2(vQ.x/max(.22,abs(tumble)),vQ.y);
    float rq=length(q), aq=atan(q.y,q.x);
    float edge=.7+.2*sin(aq*3.+seed*40.)+.08*sin(aq*7.+seed*90.);
    a=smoothstep(edge,edge-.18,rq);
    col*=tumble>0.?.75+.5*abs(tumble)-.25*q.y:.38;
  } else if(vMisc.y<1.5){    // ice shard: skewed triangle with a bright edge
    float k=(seed-.5)*.7;
    float t=.85-1.7*abs(vQ.x+k*vQ.y);
    a=smoothstep(0.,.08,t-vQ.y)*smoothstep(-.9,-.8,vQ.y);
    col+=.35*smoothstep(.25,0.,t-vQ.y);
    a*=.8;
  } else {                   // spark
    a=exp(-r*r*5.);
    col*=1.+a;
  }
  a*=vColor.a;
  outColor=vec4(col*a,a);
}
`;

// Water drops for the steamy window, drawn into their own target.
export const DROP_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aDrop;   // x, y, radius, stretch
uniform vec2 uSize;
out vec2 vQ;
flat out float vStretch;
flat out float vRadius;
void main(){
  vRadius=aDrop.z;
  vec2 p=aDrop.xy+aQuad*aDrop.z*vec2(1.,1.+aDrop.w)+vec2(0.,aDrop.z*aDrop.w);
  vQ=aQuad; vStretch=aDrop.w;
  gl_Position=vec4(p/uSize*2.-1.,0.,1.);
}
`;

export const DROP_FS = `${HEAD}
in vec2 vQ;
flat in float vStretch;
flat in float vRadius;
out vec4 outColor;
void main(){
  // Taper the top of a running drop into a tail.
  vec2 q=vec2(vQ.x*(1.+vStretch*1.6*max(vQ.y+.2,0.)),vQ.y);
  float r=length(q);
  if(r>1.) discard;
  outColor=vec4(q*.5+.5,min(vRadius/40.,1.),smoothstep(1.,.86,r));
}
`;
