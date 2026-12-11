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
  if(vMisc.y<.5){            // foil flake: ragged chip that flashes as it tumbles
    float edge=.66+.24*sin(ang*3.+seed*40.)+.08*sin(ang*7.+seed*90.);
    a=smoothstep(edge,edge-.2,r);
    col*=.55+.6*abs(sin(vMisc.x*2.3+seed*20.));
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
void main(){
  vec2 p=aDrop.xy+aQuad*aDrop.z*vec2(1.,1.+aDrop.w)+vec2(0.,aDrop.z*aDrop.w);
  vQ=aQuad; vStretch=aDrop.w;
  gl_Position=vec4(p/uSize*2.-1.,0.,1.);
}
`;

export const DROP_FS = `${HEAD}
in vec2 vQ;
flat in float vStretch;
out vec4 outColor;
void main(){
  // Taper the top of a running drop into a tail.
  vec2 q=vec2(vQ.x*(1.+vStretch*1.6*max(vQ.y+.2,0.)),vQ.y);
  float r=length(q);
  if(r>1.) discard;
  float h=sqrt(1.-r*r);
  vec2 n=q*smoothstep(0.,1.,r);
  outColor=vec4(n*.5+.5,h,smoothstep(1.,.82,r));
}
`;
